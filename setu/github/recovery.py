"""The 5-minute scan, for what no event will bring back (docs/adr/0008).

Tagged Tasks missed by hooks get their links; pending edits that lost their push
job get another one. An interrupted activation import resumes independently and
must finish before either kind of publication. GitHub is never polled: Issue and
sub-issue changes arrive as webhooks, and failed work waits in Envision Retry Job.

Each step of each Project is handled on its own: one failure never stops the rest. The
tag sweep can be long, so the scan only enqueues it, as one job per Project:

- A sweep walks the Project's tagged Tasks with no link in name order, up to the last
  name there was when it began. The route row holds how far it got, and each page
  commits its links and that checkpoint together.
- A job stops after ``SWEEP_BUDGET_SECONDS`` and enqueues the next one, so a big Project
  shares the workers. If that job is lost, the next scan resumes from the checkpoint.
- A Task that fails is logged and passed over: the next sweep tries it again.
"""

import time

import frappe
from frappe.query_builder.functions import IfNull, Max
from frappe.utils import now_datetime
from pypika.queries import QueryBuilder

from setu.github import activation, connection, link_state, links, projects, push_recovery, store

SCAN_FAILED = "GitHub sync recovery failed"
RESUMED_STATES = (activation.QUEUED, activation.FAILED)

PAGE_SIZE = 100
SWEEP_BUDGET_SECONDS = 60
SWEEP_JOB_TIMEOUT = 300
# Outlasts the job, which RQ kills 60 seconds past its timeout.
SWEEP_LOCK_SECONDS = SWEEP_JOB_TIMEOUT + 120
# What must not change under a page: the first three make it the same activation.
CHECKPOINT_FIELDS = [
	"repository",
	"sync_enabled",
	"activated_on",
	"activation_import_state",
	"recovery_cursor",
	"recovery_sweep_end",
]


def run_recovery() -> None:
	for route in projects.active_routes():
		for step in (resume_import, start_sweep, resume_pushes):
			try:
				step(route)
				frappe.db.commit()
			except Exception as exc:
				log_failure(exc, route["project"])


def log_failure(exc: Exception, project: str) -> None:
	frappe.db.rollback()
	store.log_safe(exc, SCAN_FAILED, "Project", project)
	# Persist this error before a later recovery step can roll it back.
	frappe.db.commit()  # nosemgrep: frappe-manual-commit


def resume_import(route: dict) -> None:
	state, modified = frappe.db.get_value(
		connection.PROJECT_ROUTE, route["name"], ["activation_import_state", "modified"]
	)
	if state in RESUMED_STATES or (
		state == activation.RUNNING and modified < activation.stale_import_cutoff()
	):
		activation.enqueue_import(route["project"])


def resume_pushes(route: dict) -> None:
	# Until the import merges its last page, pending keys protect local changes
	# from being overwritten by a previously fetched copy of the Issue.
	state = checkpoint(route["name"])
	if state and ready(state, route):
		push_recovery.recover(route)


def ready(state: frappe._dict, route: dict) -> bool:
	return bool(
		state.sync_enabled
		and state.repository == route["repository"]
		and state.activation_import_state not in (*RESUMED_STATES, activation.RUNNING)
	)


# The tag sweep.


def start_sweep(route: dict) -> None:
	enqueue_sweep(route["project"])


def enqueue_sweep(project: str, continuation: bool = False) -> None:
	"""A running job's own id would deduplicate its successor away, so the two ids take
	turns. That also keeps a Project to two jobs, however often the scan runs."""
	job_id = f"envision-github-tag-sweep-{project}"
	frappe.enqueue(
		"setu.github.recovery.run_sweep",
		timeout=SWEEP_JOB_TIMEOUT,
		job_id=f"{job_id}:continuation" if continuation else job_id,
		deduplicate=True,
		project=project,
		continuation=continuation,
	)


def run_sweep(project: str, continuation: bool = False) -> None:
	"""Pages until the sweep ends or the budget does. Does nothing if another job has the
	lock: that one continues the sweep. A failure waits for the next scan."""
	lock = frappe.cache.lock(
		frappe.cache.make_key(f"envision:github:tag-sweep:{project}"),
		timeout=SWEEP_LOCK_SECONDS,
		blocking=False,
	)
	try:
		if not lock.acquire():
			return
		deadline = time.monotonic() + SWEEP_BUDGET_SECONDS
		try:
			more = True
			while more and time.monotonic() < deadline:
				more = sweep_page(project, deadline)
		finally:
			lock.release()
		if more:
			enqueue_sweep(project, not continuation)
	except Exception as exc:
		log_failure(exc, project)


def sweep_page(project: str, deadline: float) -> bool:
	"""One page and its checkpoint, in one transaction. False when there is no more to do:
	the sweep ended, or the route stopped or changed."""
	route = projects.route_for(project=project)
	if not route or projects.sync_blocker(route):
		return False
	before = checkpoint(route["name"])
	# The initial import gets first chance to relink existing Issues by marker.
	if not before or not ready(before, route):
		return False
	end = before.recovery_sweep_end or last_candidate(project)
	if not end:
		return False
	cursor, more = publish_page(route, before.recovery_cursor, end, deadline)
	# Lock last, as in the import job. Discard the whole page if the route changed.
	if checkpoint(route["name"], for_update=True) != before:
		frappe.db.rollback()
		return False
	frappe.db.set_value(
		connection.PROJECT_ROUTE,
		route["name"],
		{"recovery_cursor": cursor if more else None, "recovery_sweep_end": end if more else None},
		# ``modified`` tells a stale import from a running one (resume_import).
		update_modified=False,
	)
	# Keep each page and its checkpoint atomic, and start the next page on a new snapshot.
	frappe.db.commit()  # nosemgrep: frappe-manual-commit
	return more


def publish_page(route: dict, cursor: str | None, end: str, deadline: float) -> tuple[str | None, bool]:
	project = route["project"]
	names = candidates(project, cursor, end)
	if not names:
		return cursor, False
	# A locking read sees current tags and nested-set bounds. Restrict it to
	# the selected primary keys, not the entire project scanned for matches.
	task = frappe.qb.DocType("Task")
	rows = (
		unlinked_tagged(project)
		.select(*(task[field] for field in links.TASK_FIELDS), task.lft, task.rgt)
		.where(task.name.isin(names))
		.orderby(task.name)
		.for_update()
		.run(as_dict=True)
	)
	for row in rows:
		cursor = row.name
		if links.has_github_tag(row._user_tags):
			frappe.db.savepoint("github_recover_task")
			try:
				if links.prepare_publication(row, route) and row.rgt - row.lft > 1:
					stage_descendants(row)
					# Commit a tree on its own before starting any more work.
					return cursor, True
			except Exception as exc:
				frappe.db.rollback(save_point="github_recover_task")
				store.log_safe(exc, SCAN_FAILED, "Task", row.name)
		if time.monotonic() >= deadline:
			return cursor, True
	return names[-1], len(names) == PAGE_SIZE and names[-1] != end


def stage_descendants(root: frappe._dict) -> None:
	"""Persist the tree's publication intent with its root, not in a transient job.

	Only the local tags are written here, in chunks. The normal scan publishes
	those Tasks in bounded pages (earlier names on its next pass). Pausing sync
	can't lose them, and unlink_untagged can still cancel the whole subtree.
	"""
	task = frappe.qb.DocType("Task")
	link = frappe.qb.DocType(store.ISSUE_SYNC)
	left = root.lft
	while left < root.rgt - 1:
		# Lock before rewriting _user_tags so we preserve concurrent tag edits.
		rows = (
			frappe.qb.from_(task)
			.left_join(link)
			.on(link.task == task.name)
			.select(
				*(task[field] for field in links.TASK_FIELDS),
				task.subject,
				task.lft,
				task.rgt,
				link.name.as_("existing_link"),
				link.sync_state,
			)
			.where((task.lft > left) & (task.lft < root.rgt) & (task.rgt < root.rgt))
			.where(task.project == root.project)
			.orderby(task.lft)
			.limit(PAGE_SIZE)
			.for_update()
			.run(as_dict=True)
		)
		if not rows:
			break
		pending = []
		for row in rows:
			if row.lft <= left:
				continue
			# A deliberate disconnection includes the whole branch.
			left = row.rgt if row.sync_state in link_state.MARKS else row.lft
			if (
				not row.existing_link
				and not links.ineligible_reason(row)
				and not links.has_github_tag(row._user_tags)
			):
				pending.append(row)
		if pending:
			tag_batch(pending)


def tag_batch(rows: list[frappe._dict]) -> None:
	"""The two hook-free writes of links.add_sync_tag, batched for a tree."""
	tag = links.GITHUB_TAG
	if not frappe.db.exists("Tag", tag):
		frappe.get_doc({"doctype": "Tag", "name": tag}).insert(ignore_permissions=True)
	updates = {row.name: {"_user_tags": f"{row._user_tags},{tag}" if row._user_tags else tag} for row in rows}
	frappe.db.bulk_update("Task", updates, update_modified=False)
	existing = set(
		frappe.get_all(
			"Tag Link",
			filters={"document_type": "Task", "document_name": ["in", list(updates)], "tag": tag},
			pluck="document_name",
		)
	)
	now = now_datetime()
	user = frappe.session.user
	frappe.db.bulk_insert(
		"Tag Link",
		fields=[
			"name",
			"document_type",
			"document_name",
			"tag",
			"title",
			"owner",
			"creation",
			"modified_by",
			"modified",
		],
		values=(
			(
				frappe.generate_hash(length=10),
				"Task",
				row.name,
				tag,
				(row.subject or "")[:140],
				user,
				now,
				user,
				now,
			)
			for row in rows
			if row.name not in existing
		),
	)


def checkpoint(route_name: str, *, for_update: bool = False) -> frappe._dict | None:
	return frappe.db.get_value(
		connection.PROJECT_ROUTE, route_name, CHECKPOINT_FIELDS, as_dict=True, for_update=for_update
	)


def last_candidate(project: str) -> str | None:
	task = frappe.qb.DocType("Task")
	return unlinked_tagged(project).select(Max(task.name)).run()[0][0]


def candidates(project: str, cursor: str | None, end: str) -> list[str]:
	"""No offset: publishing takes Tasks out of the result."""
	task = frappe.qb.DocType("Task")
	query = unlinked_tagged(project).select(task.name).where(task.name <= end)
	if cursor:
		query = query.where(task.name > cursor)
	return [name for (name,) in query.orderby(task.name).limit(PAGE_SIZE).run()]


def unlinked_tagged(project: str) -> QueryBuilder:
	"""Tasks that may have the ``github`` tag, and have no link in any state or repository.
	The tag match is a substring, so the caller checks the exact tag."""
	task = frappe.qb.DocType("Task")
	link = frappe.qb.DocType(store.ISSUE_SYNC)
	return (
		frappe.qb.from_(task)
		.left_join(link)
		.on(link.task == task.name)
		.where(link.name.isnull())
		.where(task.project == project)
		.where(task._user_tags.like(f"%{links.GITHUB_TAG}%"))
		.where(task.is_milestone == 0)
		.where(task.is_template == 0)
		.where(IfNull(task.status, "").notin(["Cancelled", "Template"]))
	)
