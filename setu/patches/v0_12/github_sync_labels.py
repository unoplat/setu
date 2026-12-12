"""Give every actively linked Task its GitHub sync label.

A Task now syncs with GitHub only while it carries a sync label
(setu.github.links): ``github`` on a Task published from Envision, ``origin-github``
on one imported from GitHub. Before, a Subtask published with its parent and every
imported Task synced with no label, so each active link's Task without either
label gets its origin's one here, or removing nothing would read as unlinked.

Written as Frappe's tag API writes them (``links.add_sync_tag``), with no Task or
Tag Link hook: nothing is published, checked or queued for GitHub. Running this
again changes nothing.
"""

import frappe

from setu.github import link_state, links, store


def execute() -> None:
	rows = frappe.get_all(
		store.ISSUE_SYNC,
		filters={"sync_state": ["not in", list(link_state.MARKS)], "task": ["is", "set"]},
		fields=["task", "origin"],
	)
	for row in rows:
		if links.has_sync_tag(frappe.db.get_value("Task", row.task, "_user_tags")):
			continue
		tag = links.ORIGIN_GITHUB_TAG if row.origin == "GitHub" else links.GITHUB_TAG
		links.add_sync_tag(row.task, tag)
