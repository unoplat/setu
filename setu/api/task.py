import json

import frappe
from frappe import _
from frappe.desk.doctype.tag.tag import remove_tag as frappe_remove_tag
from frappe.desk.form.assign_to import add as assign_to
from frappe.desk.form.assign_to import set_status as set_assignment_status
from frappe.model.delete_doc import get_dynamic_linked_docs, get_linked_docs, raise_link_exists_exception
from frappe.model.document import Document
from frappe.utils import format_date, getdate, today
from frappe.utils.nestedset import get_ancestors_of, get_descendants_of

from setu.access import (
	can_access_project,
	envision_endpoint,
	has_envision_access,
	is_envision_enabled,
	validate_member_users,
)
from setu.api.milestone import (
	ASSIGNED,
	as_date,
	assignee_details,
	assignees_of,
	envision_projects,
	replace_assignee,
)
from setu.api.timeline import (
	comment_on,
	delete_comment,
	document_activity,
	edit_comment,
	people_details,
	timestamp,
)
from setu.api.view import rename_filter_value
from setu.github import convert, link_state
from setu.github import links as github_links
from setu.github.store import GITHUB_LINK_DOCTYPES, ISSUE_SYNC
from setu.setup.task_types import BUILT_IN_TASK_TYPES, create_envision_task_types

# Envision's Task endpoints (Paper: 03 — Create Task, 04 — Task Created, 09 —
# Task Detail). A
# Task is the standard ERPNext Task (docs/adr/0001). Envision adds its
# Backlog and Blocked statuses and the Task's Milestone and Module links
# (setu/setup), and this
# module keeps both honest on every save, Desk included.

# The statuses a Task can be created in, one per Board column: Backlog, Todo,
# In Progress, Review, Blocked and Done. Overdue is ERPNext's to set, and the
# Cancelled column has no "+": work is cancelled, not created cancelled.
CREATE_STATUSES = ("Backlog", "Open", "Working", "Pending Review", "Blocked", "Completed")
# The statuses a Task can be moved to: every Board column's (CONTEXT.md,
# Status). A linked GitHub Issue closes as not_planned (setu.github.issues).
BOARD_STATUSES = (*CREATE_STATUSES, "Cancelled")
PRIORITIES = ("Low", "Medium", "High", "Urgent")
# The Task Types Envision shows, on ERPNext's own Task.type (setu/setup/task_types.py).
# A Task with no type, or one of someone's own, reads as a Task.
TASK_TYPES = BUILT_IN_TASK_TYPES
DEFAULT_TASK_TYPE = "Task"
# Backlog and work in progress, which ERPNext's overdue job must not reset to Overdue (Todo).
KEEP_STATUS_PAST_DUE = ("Backlog", "Working", "Pending Review", "Blocked")


class EnvisionTask:
	"""Mixed into ERPNext's Task through ``extend_doctype_class``."""

	def update_status(self):
		# ERPNext's daily job (set_tasks_as_overdue) overwrites the status of
		# every open Task past its due date with Overdue, silently (db_set, no
		# modified bump, no timeline entry). Overdue reads as the Todo column,
		# so a Task in Backlog, In Progress, in Review or Blocked would jump to Todo and
		# lose where it was. Only a Todo (Open) Task becomes Overdue; the others
		# keep their status, and the Board and Task page show them as late from
		# the due date (frontend isTaskOverdue).
		if self.status in KEEP_STATUS_PAST_DUE:
			return
		super().update_status()

	def populate_depends_on(self):
		# ERPNext saves a subtask's parent without forwarding ignore_permissions.
		# Inbound sync uses a disabled, role-less bot: carry its already-checked
		# permission bypass into that nested save, but keep all normal validation.
		if not frappe.flags.get("in_github_sync") or not self.flags.ignore_permissions:
			return super().populate_depends_on()
		if self.parent_task:
			parent = frappe.get_doc("Task", self.parent_task)
			if self.name not in [row.task for row in parent.depends_on]:
				parent.append(
					"depends_on", {"doctype": "Task Depends On", "task": self.name, "subject": self.subject}
				)
				parent.save(ignore_permissions=True)


def validate_task_links(doc, method=None) -> None:
	"""A Task's Milestone and Module must be in its own Project (doc_events)."""
	# Read with .get(): on a site that has not migrated yet the fields are missing.
	if doc.get("envision_milestone"):
		if doc.is_milestone:
			frappe.throw(_("A milestone cannot belong to another milestone."))
		milestone = frappe.db.get_value(
			"Task", doc.envision_milestone, ["is_milestone", "project"], as_dict=True
		)
		if not milestone or not milestone.is_milestone:
			frappe.throw(_("{0} is not a milestone.").format(doc.envision_milestone))
		if milestone.project != doc.project:
			frappe.throw(_("The milestone belongs to another project."))
	if doc.get("envision_module"):
		if frappe.db.get_value("Envision Module", doc.envision_module, "project") != doc.project:
			frappe.throw(_("The module belongs to another project."))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def create_task(
	project: str,
	subject: str,
	description: str | None = None,
	start_date: str | None = None,
	due_date: str | None = None,
	status: str = "Open",
	priority: str = "Medium",
	assignee: str | None = None,
	milestone: str | None = None,
	module: str | None = None,
	tags: list[str] | str | None = None,
	assignees: list[str] | str | None = None,
	parent_task: str | None = None,
	task_type: str = DEFAULT_TASK_TYPE,
) -> dict:
	"""Create a Task on a project (Paper: 03 — Create Task).

	- Opened from a Board column's "+", so the status is that column's.
	- The description arrives as HTML from Envision's rich text editor; Frappe
	  sanitizes it on save like any Text Editor value.
	- Each assignee becomes a standard Frappe assignment and the tags standard
	  Frappe document tags, so Desk, notifications and filters all see them.
	  ``assignees`` is the list of users; the older ``assignee`` (one user)
	  still works, and a request may send one or the other, not both.
	- The Task is a group, so it can hold Subtasks; Tasks created in Desk keep
	  ERPNext's default.
	- ``parent_task`` creates it as a Subtask of that Task (09k's inline "+"
	  row, 09m's "Create subtask" sheet), after check_parent_task, and notes
	  it on the parent's Activity.
	- ``task_type`` is Task (the default) or Bug, on ERPNext's Task.type.
	- POST only: the method writes, and Frappe commits after a successful POST.
	"""
	frappe.get_doc("Project", project).check_permission("read")
	check_one_assignee_field(assignee, assignees)
	if assignees is not None:
		assignees = clean_assignees(assignees, [], project)
	elif assignee:
		validate_member_users([assignee], label=_("Assignee"), project=project)

	subject = (subject or "").strip()
	if not subject:
		frappe.throw(_("Task title is required"), frappe.MandatoryError)
	if status not in CREATE_STATUSES:
		frappe.throw(_("A task cannot be created as {0}.").format(status))
	if priority not in PRIORITIES:
		frappe.throw(_("Unknown priority {0}.").format(priority))
	task_type = clean_task_type(task_type)
	# ERPNext refuses this too, but with a message about expected dates.
	if start_date and due_date and getdate(start_date) > getdate(due_date):
		frappe.throw(_("Start date cannot be after the due date."), frappe.exceptions.InvalidDates)

	task = frappe.new_doc("Task")
	task.project = project
	task.subject = subject
	task.description = (description or "").strip()
	task.exp_start_date = start_date or None
	task.exp_end_date = due_date or None
	task.status = status
	task.priority = priority
	task.type = task_type
	task.envision_milestone = milestone or None
	task.envision_module = module or None
	# ERPNext refuses a Subtask under a Task that is not a group. Only Tasks
	# created here get this default, so any Envision Task can hold Subtasks
	# (CONTEXT.md, Subtask); Desk and other ERPNext paths keep ERPNext's own.
	task.is_group = 1
	if status == "Completed":
		# Mandatory on a Completed Task, as Desk asks for it.
		task.completed_on = today()
		task.completed_by = frappe.session.user
	parent_task = (parent_task or "").strip() or None
	if parent_task:
		check_parent_task(task, parent_task)
		task.parent_task = parent_task
		check_parent_due_date(task)
	tags = clean_tags(tags)
	# Before the insert, so a refused label (origin-github by hand) fails cleanly.
	for tag in tags:
		github_links.check_sync_tag_addable(None, tag)
	if any(github_links.is_sync_tag(tag) for tag in tags):
		task.flags.envision_require_public_images = True
	task.insert()
	if parent_task:
		note_subtask(parent_task, _("Added subtask {0}").format(task.subject))

	for tag in tags:
		task.add_tag(tag)
	if tags:
		# Tags are added after the insert, so no Task hook sees them. The Tag
		# Link hook usually publishes first; this call is idempotent, and like
		# the hooks it never fails the create (recovery republishes).
		github_links.guarded(github_links.tags_changed, task.name)
	if assignees:
		set_assignees(task, assignees)
	elif assignee:
		assign_to(
			{
				"doctype": "Task",
				"name": task.name,
				"assign_to": [assignee],
				"description": subject,
			}
		)
		close_new_assignments(task, [assignee])

	return {
		"name": task.name,
		"subject": task.subject,
		"status": task.status,
		"assignees": assignee_people(task.name),
	}


@frappe.whitelist()
@envision_endpoint("user")
def get_task(name: str) -> dict:
	"""One Task and its project's title (Paper: 09 — Task Detail)."""
	return task_detail(task_doc(name))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_task(
	name: str,
	subject: str | None = None,
	description: str | None = None,
	start_date: str | None = None,
	due_date: str | None = None,
	status: str | None = None,
	priority: str | None = None,
	assignee: str | None = None,
	milestone: str | None = None,
	module: str | None = None,
	tags: list[str] | str | None = None,
	assignees: list[str] | str | None = None,
	parent_task: str | None = None,
	task_type: str | None = None,
) -> dict:
	"""Save what changed on the Task (09: one "Save changes" for all).

	As on a milestone, ``None`` (not sent) leaves a field as it is and ``""``
	clears it, so an edit here never overwrites what someone changed in Desk
	meanwhile. Saved through the Task document, so ERPNext's validation, the
	Milestone and Module checks (validate_task_links), Frappe's write
	permission check and its HTML sanitising all run as they do in Desk. It is
	all one request, so if any part fails Frappe rolls back the rest.

	``assignees`` is everyone assigned (set_assignees): ``[]`` unassigns
	everyone, Desk's assignments included. The older ``assignee`` replaces
	only the first person (replace_assignee). A request sends one or the other.

	``parent_task`` moves the Task under that Task (check_parent_task), and
	``""`` makes it a top-level Task again; both parents' Activity note the
	move. A Task with open Subtasks cannot be marked Done, but can be
	Cancelled: its Subtasks keep their own status.
	"""
	task = task_doc(name, "write")
	previous_parent = task.parent_task or None
	previous_due = as_date(task.exp_end_date)
	check_one_assignee_field(assignee, assignees)
	if assignees is not None:
		# Checked before anything is saved; people already assigned may stay
		# even if they cannot be assigned anew.
		assignees = clean_assignees(assignees, assignees_of([task.name])[task.name], task.project)

	if subject is not None:
		subject = subject.strip()
		if not subject:
			frappe.throw(_("Task title is required"), frappe.MandatoryError)
		task.subject = subject
	if description is not None:
		description = description.strip()
		if convert.html_digest(description) != convert.html_digest(task.description):
			check_description_editable(task.name)
		task.description = description
	if start_date is not None:
		task.exp_start_date = start_date or None
	if due_date is not None:
		task.exp_end_date = due_date or None
	# As on create: ERPNext refuses this too, but with a message about
	# expected dates.
	if (
		task.exp_start_date
		and task.exp_end_date
		and getdate(task.exp_start_date) > getdate(task.exp_end_date)
	):
		frappe.throw(_("Start date cannot be after the due date."), frappe.exceptions.InvalidDates)
	if status is not None:
		if status not in BOARD_STATUSES:
			frappe.throw(_("A task cannot be set to {0}.").format(status))
		if status == "Completed" and task.status != "Completed":
			check_no_open_subtasks(task)
		if status == "Completed" and task.status != "Completed" and not task.completed_on:
			# Mandatory on a Completed Task, as Desk asks for it.
			task.completed_on = today()
			task.completed_by = frappe.session.user
		task.status = status
	if priority is not None:
		if priority not in PRIORITIES:
			frappe.throw(_("Unknown priority {0}.").format(priority))
		task.priority = priority
	if task_type is not None:
		task.type = clean_task_type(task_type)
	if milestone is not None:
		task.envision_milestone = milestone or None
	if module is not None:
		task.envision_module = module or None
	if parent_task is not None:
		parent_task = parent_task.strip() or None
		# Checked last, against the status this request sets. Sending the
		# current parent again checks nothing, as ERPNext only checks a move.
		if parent_task and parent_task != previous_parent:
			check_parent_task(task, parent_task)
		task.parent_task = parent_task
	moved = (task.parent_task or None) != previous_parent
	if task.parent_task and (moved or as_date(task.exp_end_date) != previous_due):
		check_parent_due_date(task)

	cleaned_tags = clean_tags(tags) if tags is not None else None
	removed_sync_tag = False
	if cleaned_tags is not None:
		# Before anything is saved, so a label that can't link the Task again fails
		# cleanly here rather than in the Tag Link hook.
		have = {tag.casefold() for tag in task_tags(task)}
		for tag in cleaned_tags:
			if tag.casefold() not in have:
				github_links.check_sync_tag_addable(task.name, tag)
		wanted = {tag.casefold() for tag in cleaned_tags}
		removed_sync_tag = any(github_links.is_sync_tag(tag) and tag not in wanted for tag in have)
	if cleaned_tags and any(github_links.is_sync_tag(tag) for tag in cleaned_tags):
		task.flags.envision_require_public_images = True

	fields = (
		subject,
		description,
		start_date,
		due_date,
		status,
		priority,
		task_type,
		milestone,
		module,
		parent_task,
	)
	# ``moved`` too: clearing the parent leaves ``parent_task`` as None above.
	if moved or any(value is not None for value in fields):
		task.save()
	if moved:
		if previous_parent:
			note_subtask(previous_parent, _("Moved out subtask {0}").format(task.subject))
		if task.parent_task:
			note_subtask(task.parent_task, _("Moved in subtask {0}").format(task.subject))
	if cleaned_tags is not None:
		# A move under a published Task in this save publishes it with the github
		# tag (setu.github.links.prepare_publication): this request didn't remove it.
		for tag in task_tags(task):
			if github_links.is_sync_tag(tag) and tag.casefold() not in have:
				cleaned_tags.append(tag)
		replace_tags(task, cleaned_tags)
		# A github tag added later publishes too (docs/adr/0008); removing the last
		# sync label unlinks the Task and its Subtask tree for good, in this request.
		if removed_sync_tag:
			github_links.unlink_untagged(task.name)
		github_links.guarded(github_links.tags_changed, task.name)
	if assignees is not None:
		set_assignees(task, assignees)
	elif assignee is not None:
		assigned = assignees_of([task.name])[task.name]
		replace_assignee(task, assignee)
		if assignee and assignee not in assigned:
			close_new_assignments(task, [assignee])
	if cleaned_tags is not None or assignee is not None or assignees is not None or moved:
		task.reload()
	return task_detail(task)


def clean_task_type(value: str | None) -> str:
	"""One of TASK_TYPES, its Task Type record made first if someone deleted it."""
	value = (value or "").strip()
	if value not in TASK_TYPES:
		frappe.throw(_("Unknown task type {0}.").format(value))
	if not frappe.db.exists("Task Type", value):
		create_envision_task_types()
	return value


def task_type_of(value: str | None) -> str:
	"""The type Envision shows: blank, or a type of someone's own, is a Task."""
	return value if value in TASK_TYPES else DEFAULT_TASK_TYPE


def description_edit_on_github(task_name: str) -> bool:
	"""Whether the linked Issue's body uses formatting Envision can't keep, so the
	description may only be edited on GitHub (setu.github.convert.blocks_edit). An
	unlinked or deleted link no longer syncs, so it does not hold the description."""
	return bool(
		frappe.db.exists(
			ISSUE_SYNC,
			{"task": task_name, "inbound_lossy": 1, "sync_state": ("not in", list(link_state.MARKS))},
		)
	)


def check_description_editable(task_name: str) -> None:
	if description_edit_on_github(task_name):
		frappe.throw(
			_("Edit this on GitHub; it uses formatting Envision can't keep."), frappe.PermissionError
		)


def check_parent_task(task: Document, parent: str) -> None:
	"""Refuse ``parent`` as the Task's parent before saving, readably.

	ERPNext checks most of this too, but with Desk links in its messages, and
	it saves the parent (populate_depends_on), so the user must be able to
	edit it. Desk Tasks are not groups and cannot hold Subtasks.
	"""
	if not frappe.db.exists("Task", parent):
		frappe.throw(_("Task {0} not found").format(parent), frappe.DoesNotExistError)
	doc = frappe.get_doc("Task", parent)
	if not doc.has_permission("read"):
		# Reported as missing, so the name reveals nothing.
		frappe.throw(_("Task {0} not found").format(parent), frappe.DoesNotExistError)
	check_parent_rules(task, doc)
	if not doc.has_permission("write"):
		frappe.throw(
			_("You can't edit {0}, so you can't add subtasks to it.").format(parent), frappe.PermissionError
		)


def check_parent_rules(task: Document, doc: Document) -> None:
	"""The rules for ``doc`` as the Task's parent, without the user's
	permission checks: GitHub sub-issue changes are applied by the
	integration user (setu.github.inbound) under the same rules."""
	parent = doc.name
	if doc.is_milestone:
		frappe.throw(_("A milestone can't hold subtasks."))
	if doc.is_template:
		frappe.throw(_("A template can't hold subtasks."))
	if doc.status == "Cancelled":
		frappe.throw(_("{0} is cancelled and can't hold subtasks.").format(parent))
	if doc.project != task.project:
		frappe.throw(_("The parent task belongs to another project."))
	if not doc.is_group:
		frappe.throw(_("{0} can't hold subtasks.").format(parent))
	if not task.is_new():
		if parent == task.name:
			frappe.throw(_("A task can't be its own subtask."))
		if parent in get_descendants_of("Task", task.name, ignore_permissions=True):
			frappe.throw(_("A task can't move under one of its own subtasks."))
	if doc.status == "Completed" and task.status not in ("Completed", "Cancelled"):
		frappe.throw(_("{0} is Done. Reopen it before adding open subtasks.").format(parent))


def check_parent_due_date(task: Document) -> None:
	"""A Subtask is due by its parent's due date, as ERPNext requires; the
	caller runs this when the Task is new, moved or its due date changed."""
	if not task.exp_end_date:
		return
	parent_due = frappe.db.get_value("Task", task.parent_task, "exp_end_date")
	if parent_due and getdate(task.exp_end_date) > getdate(parent_due):
		frappe.throw(
			_("The due date can't be after the parent task's due date, {0}.").format(format_date(parent_due)),
			frappe.exceptions.InvalidDates,
		)


def check_no_open_subtasks(task: Document) -> None:
	"""A Task is Done only once its Subtasks are: ERPNext refuses it too (each
	Subtask is in its parent's Depends On), naming one Task ID."""
	count = frappe.db.count(
		"Task", {"parent_task": task.name, "status": ["not in", ["Completed", "Cancelled"]]}
	)
	if count == 1:
		frappe.throw(_("1 subtask is still open. Finish it before marking this task Done."))
	if count:
		frappe.throw(
			_("{0} subtasks are still open. Finish them before marking this task Done.").format(count)
		)


def note_subtask(parent: str, text: str) -> None:
	"""Note a Subtask added, moved in or moved out on the parent's Activity
	(09k), as an Info comment, which document_activity lists as plain text."""
	frappe.get_doc("Task", parent).add_comment("Info", text)


def check_one_assignee_field(assignee: str | None, assignees) -> None:
	"""``assignee`` (one) and ``assignees`` (all) would disagree: one or the
	other per request, ``""`` and ``[]`` included."""
	if assignee is not None and assignees is not None:
		frappe.throw(_("Send either assignee or assignees, not both."))


def clean_assignees(assignees: list[str] | str, assigned: list[str], project: str | None = None) -> list[str]:
	"""The users in ``assignees``, trimmed, without repeats, in the order sent.

	A list, or one sent as JSON. Users not already ``assigned`` must be ones
	the picker offers (setu.api.user.list_assignees): enabled System Users
	who can open the Task's ``project`` (its members and Envision
	Administrators). Someone already assigned may stay after being disabled
	or removed from the project, so keeping the same people never fails.
	"""
	values = assignees
	if isinstance(assignees, str):
		try:
			values = frappe.parse_json(assignees)
		except ValueError:
			values = None
	if not isinstance(values, list | tuple):
		frappe.throw(_("Assignees must be a list of users."))
	users: dict[str, None] = {}
	for user in values:
		if not isinstance(user, str) or not user.strip():
			frappe.throw(_("Each assignee must be a user."))
		users[user.strip()] = None

	# User names compare without case in the database; use the stored name.
	found = (
		{
			row.name.casefold(): row
			for row in frappe.get_all(
				"User",
				filters={"name": ["in", list(users)]},
				fields=["name", "enabled", "user_type"],
			)
		}
		if users
		else {}
	)
	kept = {user.casefold(): user for user in assigned}
	cleaned: dict[str, None] = {}
	for user in users:
		key = user.casefold()
		if key in kept:
			cleaned[kept[key]] = None
			continue
		row = found.get(key)
		if not row:
			frappe.throw(_("User {0} does not exist.").format(user))
		if not row.enabled:
			frappe.throw(_("User {0} is disabled.").format(row.name))
		if row.user_type != "System User":
			frappe.throw(_("User {0} cannot be assigned to tasks.").format(row.name))
		if not has_envision_access(row.name):
			frappe.throw(_("User {0} does not have access to Envision.").format(row.name))
		if is_envision_enabled(project) and not can_access_project(project, row.name):
			frappe.throw(_("User {0} is not a member of this project.").format(row.name))
		cleaned[row.name] = None
	return list(cleaned)


def set_assignees(task, users: list[str]) -> None:
	"""Make ``users`` everyone assigned to the Task, through Frappe's own
	assignment API as Desk's "Assign To" does.

	Only the difference changes: people who stay keep their assignment (Open,
	or Closed on a Done Task) and their place, so sending the same people
	again does nothing. New people are added before anyone is removed, so a
	refused assignment (document sharing off and no access) fails the request
	first. A removed person's every assignment is cancelled, not only one.
	"""
	assigned = assignees_of([task.name])[task.name]
	added = [user for user in users if user not in assigned]
	removed = [user for user in assigned if user not in users]
	if added:
		assign_to(
			{
				"doctype": "Task",
				"name": task.name,
				"assign_to": added,
				"description": task.subject,
			}
		)
	if removed:
		for todo in frappe.get_all(
			"ToDo",
			filters={
				"reference_type": "Task",
				"reference_name": task.name,
				"allocated_to": ["in", removed],
				"status": ["in", ASSIGNED],
			},
			fields=["name", "allocated_to"],
		):
			set_assignment_status(
				"Task", task.name, todo=todo.name, assign_to=todo.allocated_to, status="Cancelled"
			)
	close_new_assignments(task, added)


def close_new_assignments(task, users: list[str]) -> None:
	"""Close the assignments just given to ``users`` on a Done Task.

	ERPNext closes a Task's assignments as it is Completed, but one added
	afterwards would stay Open, on the person's to-do list for finished work.
	Only these people's Open assignments are closed: anyone else keeps theirs.
	"""
	if task.status != "Completed" or not users:
		return
	for todo in frappe.get_all(
		"ToDo",
		filters={
			"reference_type": "Task",
			"reference_name": task.name,
			"allocated_to": ["in", users],
			"status": "Open",
		},
		fields=["name", "allocated_to"],
	):
		set_assignment_status("Task", task.name, todo=todo.name, assign_to=todo.allocated_to, status="Closed")


def assignee_people(task: str) -> list[dict]:
	"""Name and avatar of everyone assigned to the Task, first assigned first."""
	users = assignees_of([task])[task]
	people = people_details(set(users))
	return [people[user] for user in users if user in people]


def replace_tags(task, tags: list[str]) -> None:
	"""Make ``tags`` the Task's document tags, in Frappe's own tag records."""
	current = task_tags(task)
	wanted = {tag.casefold() for tag in tags}
	for tag in current:
		if tag.casefold() not in wanted:
			task.remove_tag(tag)
	have = {tag.casefold() for tag in current}
	for tag in tags:
		if tag.casefold() not in have:
			task.add_tag(tag)


def task_tags(task) -> list[str]:
	"""The Task's document tags, in the order they were added.

	Read from ``_user_tags`` rather than ``Document.get_tags``, which drops the
	first tag whenever the column has no leading comma.
	"""
	value = frappe.db.get_value("Task", task.name, "_user_tags") or ""
	return [tag for tag in value.split(",") if tag]


@frappe.whitelist()
@envision_endpoint("user")
def get_task_activity(name: str) -> dict:
	"""The Task's timeline (09: "Activity (Frappe form timeline)")."""
	return document_activity(task_doc(name))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def add_task_comment(name: str, content: str, reply_to: str | None = None) -> dict:
	"""Comment on a Task (09: "Comment"), as Desk's timeline does."""
	return comment_on(task_doc(name, "read"), content, reply_to)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_task_comment(name: str, comment: str, content: str) -> dict:
	"""Edit the signed-in user's own comment on a Task."""
	return edit_comment(task_doc(name, "read"), comment, content)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_task_comment(name: str, comment: str) -> dict:
	"""Delete the signed-in user's own comment on a Task."""
	return delete_comment(task_doc(name, "read"), comment)


def task_doc(name: str, ptype: str = "read"):
	"""A Task the Board shows, after the permission check.

	Milestones have a page of their own and templates are not project work, so
	both are reported as missing and this page never opens or changes one.
	"""
	task = frappe.get_doc("Task", name)
	task.check_permission(ptype)
	if task.is_milestone or task.is_template:
		frappe.throw(_("Task {0} not found").format(name), frappe.DoesNotExistError)
	return task


# The Tasks Envision lists on a project, its milestones and its modules: not
# milestones or templates (frontend/src/lib/tasks.ts, useProjectTasks).
# Cancelled Tasks are listed, in their own Board column, but count for
# nothing in progress (``PROGRESS_TASKS``).
LIVE_TASKS = {
	"is_milestone": 0,
	"is_template": 0,
	"status": ["!=", "Template"],
}
# The Tasks a milestone's progress counts: those listed, less Cancelled.
PROGRESS_TASKS = {**LIVE_TASKS, "status": ["not in", ["Template", "Cancelled"]]}


# What the Board needs of each Task (frontend/src/lib/tasks.ts, TaskSummary).
# ``parent_task`` and ``is_group`` serve the Subtasks table and the Parent
# picker, which greys out Desk Tasks that cannot hold Subtasks.
TASK_LIST_FIELDS = [
	"name",
	"subject",
	"status",
	"priority",
	"type",
	"exp_start_date",
	"exp_end_date",
	"_user_tags",
	"envision_milestone",
	"envision_module",
	"parent_task",
	"is_group",
]


@frappe.whitelist()
@envision_endpoint("user")
def list_project_tasks(project: str) -> list[dict]:
	"""A project's Tasks as the Board lists them."""
	frappe.get_doc("Project", project).check_permission("read")
	return board_tasks({"project": project})


@frappe.whitelist()
@envision_endpoint("user")
def list_my_tasks() -> list[dict]:
	"""My tasks (CONTEXT.md): the Tasks assigned to the signed-in user on every
	Envision-enabled Project they can read, as the Board lists them, each also
	with its project, the titles of its Milestone and Module, and when its
	Status last changed (``status_since``, Home's "Blocked for 6 days").

	Assignment is read from ToDo (``ASSIGNED``), not ``_assign``, so a Done
	Task stays on My tasks.
	"""
	if not frappe.has_permission("Task", "read"):
		frappe.throw(
			_(
				"You don't have permission to view Tasks. Ask an administrator to give you the Envision User role in Frappe Desk."
			),
			frappe.PermissionError,
		)
	tasks = frappe.get_all(
		"ToDo",
		filters={
			"reference_type": "Task",
			"allocated_to": frappe.session.user,
			"status": ["in", ASSIGNED],
		},
		pluck="reference_name",
		distinct=True,
	)
	projects = envision_projects()
	if not tasks or not projects:
		return []
	rows = board_tasks(
		{"name": ["in", tasks], "project": ["in", list(projects)]},
		[*TASK_LIST_FIELDS, "project", "modified"],
	)
	# The user can read these Tasks, so their Milestone and Module titles too.
	milestones = titles("Task", "subject", {row.envision_milestone for row in rows})
	modules = titles("Envision Module", "module_name", {row.envision_module for row in rows})
	since = status_changed_at([row.name for row in rows])
	for row in rows:
		modified = row.pop("modified")
		row["status_since"] = timestamp(since.get(row.name) or modified)
		row["project_name"] = projects[row.project]
		row["milestone_subject"] = milestones.get(row.envision_milestone)
		row["module_name"] = modules.get(row.envision_module)
	return rows


def status_changed_at(tasks: list[str]) -> dict:
	"""When each Task's Status last changed, from its Version rows (Task has
	track_changes on, setup/property_setters.py), in one query. A Task whose
	Status never changed since it was tracked has no entry."""
	if not tasks:
		return {}
	since = {}
	for version in frappe.get_all(
		"Version",
		filters={"ref_doctype": "Task", "docname": ["in", tasks], "data": ["like", '%"status"%']},
		fields=["docname", "data", "creation"],
		order_by="creation desc",
	):
		if version.docname in since:
			continue
		try:
			changed = json.loads(version.data or "{}").get("changed") or []
		except ValueError:
			continue
		if any(fieldname == "status" for fieldname, *_values in changed):
			since[version.docname] = version.creation
	return since


def board_tasks(filters: dict, fields: list[str] = TASK_LIST_FIELDS) -> list[dict]:
	"""Tasks as the Board lists them (``LIVE_TASKS``), through Task permissions,
	latest change first, each with everyone assigned to it (``assignees_of``),
	so a Done Task keeps its avatar and its place under an Assignee filter."""
	rows = frappe.get_list(
		"Task",
		filters={**filters, **LIVE_TASKS},
		fields=fields,
		order_by="modified desc",
		limit_page_length=500,
	)
	assigned = assignees_of([row.name for row in rows])
	for row in rows:
		row["assignees"] = assigned[row.name]
		row["type"] = task_type_of(row.get("type"))
	return rows


def titles(doctype: str, field: str, names: set[str | None]) -> dict[str, str]:
	"""``field`` of each named record, in one query. Blank names are skipped."""
	names = {name for name in names if name}
	if not names:
		return {}
	return dict(
		frappe.get_all(doctype, filters={"name": ["in", list(names)]}, fields=["name", field], as_list=True)
	)


def live_task_count(filters: dict) -> int:
	"""Tasks matching ``filters`` that Envision lists (``LIVE_TASKS``)."""
	return frappe.db.count("Task", {**filters, **LIVE_TASKS})


def task_subtree(task) -> list[str]:
	"""All descendants and the Task, children before parents.

	Include Cancelled Tasks and every depth: the confirm must count everything
	that will be deleted, not just the subtasks visible on the Board.
	"""
	descendants = get_descendants_of("Task", task.name, ignore_permissions=True)
	return frappe.get_all(
		"Task",
		filters={"name": ["in", [task.name, *descendants]]},
		pluck="name",
		order_by="lft desc",
	)


@frappe.whitelist()
@envision_endpoint("user")
def count_subtasks(name: str) -> dict:
	"""How many descendant Tasks a permanent delete would remove."""
	task = task_doc(name, "delete")
	return {"subtasks": len(task_subtree(task)) - 1}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_task(name: str) -> dict:
	"""Permanently delete a Task and its entire subtree after confirmation.

	Require delete permission on every Task before any mutation. Internal
	dependency rows go first, then children before parents. The surviving parent's
	automatic subtask dependency is removed through ERPNext's normal cleanup.
	Other external links (including Tasks' dependencies and Timesheets) keep
	Frappe's normal delete protections: any failure rolls back the entire operation. No
	archive, grace period, or Deleted Document recovery copy is created. A linked
	GitHub Issue is deleted too, after commit (setu.github.links.on_task_trash).
	"""
	task = task_doc(name, "delete")
	documents = subtree_documents(task)
	for doc in documents:
		doc.check_permission("delete")
	delete_task_tree(documents)
	return {"name": task.name, "subject": task.subject, "subtasks": len(documents) - 1}


def subtree_documents(task: Document) -> list[Document]:
	"""The Task and every descendant, children before parents."""
	return [frappe.get_doc("Task", task_name) for task_name in task_subtree(task)]


def delete_task_tree(documents: list[Document], *, ignore_permissions: bool = False) -> None:
	"""Delete ``subtree_documents`` through Frappe's normal delete, so its validation
	and hooks run for each. One refusal raises and undoes the whole tree.

	``ignore_permissions`` is for the GitHub integration user, which has no roles: a
	person's delete keeps Frappe's own permission check here as well as the caller's.
	"""
	tree = [doc.name for doc in documents]
	tree_names = set(tree)
	frappe.db.savepoint("delete_task_tree")
	try:
		# ERPNext's on_trash removes this automatic dependency from the parent.
		# Do that cleanup before our preflight, which would otherwise refuse a
		# subtask's deletion before on_trash can run. A later refusal rolls this
		# parent save back too; unrelated dependencies still block deletion.
		for doc in documents:
			if doc.parent_task and doc.parent_task not in tree_names:
				doc.remove_from_parent_depends_on(doc.parent_task)
		check_tree_links(documents, tree_names)
		# Dependencies internal to the deleted tree can go as well. References
		# from any other surviving Task remain subject to the preflight above.
		frappe.db.delete(
			"Task Depends On",
			{"parenttype": "Task", "parent": ["in", tree], "task": ["in", tree]},
		)
		for task_name in tree:
			frappe.delete_doc(
				"Task", task_name, delete_permanently=True, ignore_permissions=ignore_permissions
			)
	except Exception:
		frappe.db.rollback(save_point="delete_task_tree")
		raise


def check_tree_links(documents: list[Document], tree_names: set[str]) -> None:
	"""Check every external link before deleting anything: Frappe also removes
	attachments from disk, which a database rollback alone cannot restore."""
	for doc in documents:
		for link in [*get_linked_docs(doc), *get_dynamic_linked_docs(doc)]:
			if link["reference_doctype"] == "Task" and link["reference_docname"] in tree_names:
				continue
			# A GitHub link and its Retry Job rows let go of the Task as it is
			# deleted (setu.github.links.on_task_trash), before Frappe's own check.
			if link["reference_doctype"] in GITHUB_LINK_DOCTYPES:
				continue
			raise_link_exists_exception(
				doc, link["reference_doctype"], link["reference_docname"], link.get("at_position", "")
			)


def task_detail(task) -> dict:
	return {
		"name": task.name,
		"subject": task.subject,
		"description": task.description or "",
		"status": task.status,
		"priority": task.priority,
		"type": task_type_of(task.get("type")),
		"start_date": as_date(task.exp_start_date),
		"due_date": as_date(task.exp_end_date),
		# The first assignee, for screens that show one, and everyone.
		"assignee": assignee_details([task.name]).get(task.name),
		"assignees": assignee_people(task.name),
		"milestone": task.get("envision_milestone") or None,
		"module": task.get("envision_module") or None,
		# 09l: the breadcrumb, the "Subtask of …" pill and the rail's Parent row.
		"parent_task": task.parent_task or None,
		"is_group": bool(task.is_group),
		"ancestors": task_ancestors(task),
		"tags": task_tags(task),
		"requires_public_images": github_links.requires_public_images(task.name, user_tags=task._user_tags),
		"description_edit_on_github": description_edit_on_github(task.name),
		"project": task.project,
		"project_name": frappe.db.get_value("Project", task.project, "project_name")
		if task.project
		else None,
		"owner": task.owner,
		"creation": timestamp(task.creation),
		"modified": timestamp(task.modified),
		# Read-only viewers see the page without Save or the editor.
		"can_write": bool(task.has_permission("write")),
		"can_delete": bool(task.has_permission("delete")),
	}


def task_ancestors(task: Document) -> list[dict[str, str]]:
	"""The Task's parents, from the top-level Task down to its direct parent.

	Read without permission checks, like get_ancestors_of itself: ERPNext keeps
	a Subtask in its parent's project, so they are the project's Tasks.
	"""
	if not task.parent_task:
		return []
	names: list[str] = get_ancestors_of("Task", task.name, order_by="lft asc")
	subjects = titles("Task", "subject", set(names))
	return [{"name": name, "subject": subjects.get(name, name)} for name in names]


@frappe.whitelist()
@envision_endpoint("user")
def list_tags() -> dict:
	"""Every Frappe tag on the site, for the Tags picker. Tags are site-wide.

	``can_delete`` is whether this user may delete a tag everywhere (03e),
	which Frappe gives System Managers only.
	"""
	return {
		"tags": frappe.get_list("Tag", pluck="name", order_by="name asc", limit_page_length=0),
		"can_delete": bool(frappe.has_permission("Tag", "delete")),
	}


@frappe.whitelist()
@envision_endpoint("user")
def get_tag_usage(tag: str) -> dict:
	"""Where a tag is, for the confirm before deleting it everywhere (03f)."""
	frappe.has_permission("Tag", "delete", throw=True)
	documents = tagged_documents(tag)
	tasks = [name for doctype, name in documents if doctype == "Task"]
	# Only the projects this user can open count, so the number reveals nothing.
	projects = (
		frappe.get_list(
			"Task", filters={"name": ["in", tasks]}, pluck="project", distinct=True, limit_page_length=0
		)
		if tasks
		else []
	)
	return {
		"tasks": len(tasks),
		# A count, not names: the confirm says how much, not where.
		"projects": len([project for project in projects if project]),
		# Tags are site-wide: Desk can put the same one on any document.
		"others": len(documents) - len(tasks),
	}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_tag(tag: str) -> dict:
	"""Delete a tag everywhere (03f): off every document, then the Tag itself.

	Deleting a Tag leaves documents' ``_user_tags`` and Tag Links behind, and a
	Tag Link would block the delete, so both go first. The permission checked
	is the Tag's, not each document's: a tag belongs to the whole site.
	"""
	frappe.has_permission("Tag", "delete", throw=True)
	github_links.guard_sync_tag_change(tag)
	documents = tagged_documents(tag)
	key = tag.casefold()
	for doctype, name in documents:
		value = frappe.db.get_value(doctype, name, "_user_tags") or ""
		kept = [t for t in value.split(",") if t and t.casefold() != key]
		frappe.db.set_value(doctype, name, "_user_tags", ",".join(kept), update_modified=False)
	frappe.db.delete("Tag Link", {"tag": tag})
	if frappe.db.exists("Tag", tag):
		frappe.delete_doc("Tag", tag)
	return {"tasks": sum(1 for doctype, _name in documents if doctype == "Task")}


def tagged_documents(tag: str) -> list[tuple[str, str]]:
	"""Every document with ``tag``, as (doctype, name).

	Tag Links index the tags Desk added. Tasks are also read from their own
	``_user_tags``, which is what the Board shows, in case a tag there has no
	Tag Link.
	"""
	key = tag.casefold()
	documents = {
		(link.document_type, link.document_name)
		for link in frappe.get_all(
			"Tag Link", filters={"tag": tag}, fields=["document_type", "document_name"]
		)
	}
	# LIKE narrows the rows; the exact match is on the comma-separated tags.
	for task in frappe.get_all(
		"Task", filters={"_user_tags": ["like", f"%{tag}%"]}, fields=["name", "_user_tags"]
	):
		if key in {t.casefold() for t in (task._user_tags or "").split(",")}:
			documents.add(("Task", task.name))
	return sorted(documents)


@frappe.whitelist()
@envision_endpoint("authenticated")
def remove_tag(tag: str, dt: str, dn: str) -> None:
	"""Frappe's ``remove_tag``, which Desk's tag editor and REST call (hooks.py
	override_whitelisted_methods), then the unlink a removed sync label means.

	Frappe's tag removal runs no document hook, so this is the only place Desk's
	removal is seen. Same transaction: the label and the link go together.
	"""
	if dt == "Board Message":
		from setu.project_access import guard_board_edit

		guard_board_edit(dn)
	# Frappe also accepts removal of an absent tag. Only a real removal can
	# cancel a pending publication and permanently disconnect its subtree.
	removed_sync_tag = (
		dt == "Task"
		and github_links.is_sync_tag(tag)
		and tag.strip().casefold() in github_links.tag_keys(frappe.db.get_value("Task", dn, "_user_tags"))
	)
	frappe_remove_tag(tag, dt, dn)
	if removed_sync_tag:
		github_links.unlink_untagged(dn)


@frappe.whitelist()
@envision_endpoint("authenticated")
def get_tagged_docs(doctype: str, tag: str):
	"""Desk's native tag lookup checks only the DocType, not the project."""
	from frappe.desk.doctype.tag.tag import get_tagged_docs as frappe_get_tagged_docs

	if doctype != "Board Message":
		return frappe_get_tagged_docs(doctype, tag)
	from setu.access import require_envision_access

	require_envision_access()
	return frappe.get_list(
		"Board Message",
		filters={"_user_tags": ("like", tag)},
		fields=["name"],
		as_list=True,
		limit_page_length=0,
	)


def guard_tag_rename(doc, method=None, old: str | None = None, new: str | None = None, merge=False) -> None:
	"""Tag ``before_rename``: a sync label is never renamed, and no tag becomes one,
	because ``retag_documents`` would link or unlink every Task carrying it unseen."""
	for tag in (old or doc.name, new):
		github_links.guard_sync_tag_change(tag)


def guard_tag_delete(doc, method=None) -> None:
	"""Tag ``on_trash``, for Desk and REST: as ``delete_tag`` refuses it."""
	github_links.guard_sync_tag_change(doc.name)


def rename_tag(doc, method, old: str, new: str, merge: bool) -> None:
	"""Tag ``after_rename``: carry a renamed (or merged) tag to where it is used.

	Frappe's rename updates Tag Links, which are Link fields, but not each
	document's ``_user_tags``, which the Board, Task page and tag filter read,
	nor the tag filters saved in Custom Views.
	"""
	retag_documents(old, new)
	rename_filter_value("tag", old, new)


def retag_documents(old: str, new: str) -> None:
	"""Swap ``old`` for ``new`` in every document's ``_user_tags``.

	By ``after_rename`` the Tag Links already point at ``new``, so they only
	say which doctypes to search; the old name is found in ``_user_tags``. The
	other tags keep their place, and a leading comma stays.
	"""
	keys = {old.casefold(), new.casefold()}
	doctypes = set(frappe.get_all("Tag Link", filters={"tag": new}, pluck="document_type", distinct=True))
	doctypes.add("Task")
	for doctype in sorted(doctypes):
		# Frappe adds ``_user_tags`` only once a doctype is first tagged, and a
		# stale Tag Link can outlive its doctype's table; neither has tags.
		if not frappe.db.table_exists(doctype) or not frappe.db.has_column(doctype, "_user_tags"):
			continue
		# LIKE narrows the rows; the exact match is on the comma-separated tags.
		for row in frappe.get_all(
			doctype, filters={"_user_tags": ["like", f"%{old}%"]}, fields=["name", "_user_tags"]
		):
			value = row._user_tags or ""
			tags, placed = [], False
			for tag in value.split(","):
				if tag.casefold() not in keys:
					tags.append(tag)
				elif not placed:
					# A merge, or a document that had both, keeps one ``new``.
					tags.append(new)
					placed = True
			retagged = ",".join(tags)
			if retagged != value:
				frappe.db.set_value(doctype, row.name, "_user_tags", retagged, update_modified=False)


def clean_tags(tags: list[str] | str | None) -> list[str]:
	"""Trimmed, without blanks or repeats, in the order they were picked."""
	values = frappe.parse_json(tags) if isinstance(tags, str) else tags
	seen: dict[str, None] = {}
	for tag in values or []:
		tag = str(tag).strip()
		if tag and tag.casefold() not in {t.casefold() for t in seen}:
			seen[tag] = None
	return list(seen)
