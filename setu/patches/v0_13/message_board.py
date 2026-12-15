"""Backfill existing messages without changing their edit history or activity order."""

from collections import Counter

import frappe
from frappe.query_builder.functions import Count, Max

from setu.envision.doctype.board_message.board_message import PIN_LIMIT
from setu.search import EnvisionSearch
from setu.search_maintenance import queue


def execute() -> None:
	Message = frappe.qb.DocType("Board Message")
	Comment = frappe.qb.DocType("Comment")
	rows = (
		frappe.qb.from_(Message)
		.left_join(Comment)
		.on(
			(Comment.reference_doctype == "Board Message")
			& (Comment.reference_name == Message.name)
			& (Comment.comment_type == "Comment")
		)
		.select(
			Message.name,
			Message.creation,
			Count(Comment.name).as_("replies"),
			Max(Comment.creation).as_("latest"),
		)
		.groupby(Message.name, Message.creation)
		.run(as_dict=True)
	)
	if not rows:
		return
	frappe.db.set_value("Board Message", {"category": "Discussion"}, "category", "", update_modified=False)
	frappe.db.bulk_update(
		"Board Message",
		{
			row.name: {"comment_count": row.replies, "last_activity_at": row.latest or row.creation}
			for row in rows
		},
		update_modified=False,
	)
	# Old boards had no limit or pin timestamp. Keep the first five in
	# their previous display order; the rest remain ordinary active posts.
	pins = Counter()
	excess = []
	for row in frappe.get_all(
		"Board Message",
		filters={"is_pinned": 1, "is_archived": 0},
		fields=["name", "project"],
		order_by="creation desc, name desc",
	):
		pins[row.project] += 1
		if pins[row.project] > PIN_LIMIT:
			excess.append(row.name)
	if excess:
		frappe.db.set_value("Board Message", {"name": ("in", excess)}, "is_pinned", 0, update_modified=False)
	if EnvisionSearch().index_exists():
		for row in rows:
			queue("Board Message", row.name)
