"""Outbound edits left with nothing to push them (docs/adr/0008).

An edit commits its keys in link.delta, and only then is its push job enqueued. If that
enqueue fails, or the worker dies during the push, the keys stay with no job and no Retry
Job row. The 5-minute scan finds them here and enqueues the push again.
"""

import frappe
from frappe.query_builder.functions import JSONValue
from frappe.utils import add_to_date, now_datetime
from frappe.utils.background_jobs import create_job_id, get_queue

from setu.github import client, delta, link_state, links, store

# Links looked at per Project and scan, and so the most pushes one scan enqueues.
PAGE_SIZE = 100
# Longer than any gap between an edit's commit and its enqueue.
GRACE_MINUTES = 5
CURSOR_TTL = 24 * 60 * 60


def recover(route: dict) -> None:
	"""Enqueue the push of one page of the route's stranded links.

	``route`` syncs now (``projects.active_routes``). Writes nothing to the database and
	never commits: the pushes and the cursor wait for the caller's commit, and its rollback
	drops both. If an enqueue fails in that commit, the cursor stays and the next scan reads
	the same page. Otherwise each scan starts after the last page, whatever became of it, so
	links that keep failing never hold up the rest.

	The checks here only avoid useless jobs. The push job takes the link's lock and reads
	link.delta again, so a duplicate finds nothing to send.
	"""
	if client.backoff_until(route["repository_row"].installation):
		return
	# A disposable fairness hint, not a publication checkpoint. Losing it only
	# restarts the scan: link.delta remains the durable record of all work.
	key = f"envision:github:push_recovery:{route['name']}"
	page = pending_links(route, frappe.cache.get_value(key, use_local_cache=False) or "")
	waiting = [link for link in page if delta.parse_delta(link.delta)]
	if waiting:
		busy = links_with_retry_row([link.name for link in waiting])
		active = active_push_ids()
		for link in waiting:
			task_name = link.task or link.name
			if link.name not in busy and create_job_id(delta.outbound_job_key(task_name)) not in active:
				# A new job id: a lost job's record can still say queued, and would block its own.
				links.enqueue_push(link.name, task_name, rerun=True)
	# A short page is the last one, so the next scan starts over.
	cursor = page[-1].name if len(page) == PAGE_SIZE else ""
	frappe.db.after_commit.add(lambda: frappe.cache.set_value(key, cursor, expires_in_sec=CURSOR_TTL))


def pending_links(route: dict, after: str) -> list[frappe._dict]:
	"""Links holding keys since before the grace period. ``to_be_deleted`` counts: its
	Issue still has to go. An edit bumps ``modified``; a push doesn't."""
	return frappe.get_all(
		store.ISSUE_SYNC,
		filters={
			"project": route["project"],
			"repository_id": route["repository"],
			"sync_state": ["!=", link_state.UNLINKED],
			"delta": ["is", "set"],
			"modified": ["<", add_to_date(now_datetime(), minutes=-GRACE_MINUTES)],
			"name": [">", after],
		},
		fields=["name", "task", "delta"],
		order_by="name asc",
		limit_page_length=PAGE_SIZE,
	)


def links_with_retry_row(names: list[str]) -> set[str]:
	"""Links whose work the retry cron owns. By ``target.link``, as in ``links.outbound_job``,
	but in one query for the whole page."""
	job = frappe.qb.DocType(store.RETRY_JOB)
	link = JSONValue(job.target, "$.link")
	rows = (
		frappe.qb.from_(job)
		.select(link)
		.where(job.job_key.like(f"{delta.OUTBOUND_KEY_PREFIX}%"))
		.where(link.isin(names))
		.run()
	)
	return {name for (name,) in rows}


def active_push_ids() -> set[str]:
	"""Ids of the jobs queued or running where ``links.enqueue_push`` puts them, with a
	rerun's id cut back to its Task's."""
	queue = get_queue("default")
	# Queued first: a job starting between the two reads is then seen at least once.
	ids = [*queue.get_job_ids(), *queue.started_job_registry.get_job_ids(cleanup=False)]
	return {job_id.partition("|rerun|")[0] for job_id in ids}
