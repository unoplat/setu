"""ADR 0004: why Envision Board Read.

A per-user, durable timestamp is needed to count new replies, place a divider
and move the marker back on request. `_seen` is untimed and reset on save;
View Logs expire and accumulate per visit; Inbox notifications are optional
and cleared independently. Document Follow records subscriptions, not reads.
One indexed row per user/message keeps this independent of all four.
"""

from datetime import datetime

import frappe
from frappe.model.document import Document
from frappe.utils import now_datetime

from setu.access import is_envision_admin
from setu.envision.doctype.board_message.board_message import get_permission_query_conditions as message_scope

READ = "Envision Board Read"


class EnvisionBoardRead(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		board_message: DF.Link
		last_read_at: DF.Datetime
		user: DF.Link
	# end: auto-generated types


def on_doctype_update():
	frappe.db.add_unique(READ, ["user", "board_message"], constraint_name="unique_user_board_message")


def has_permission(doc, ptype="read", user=None) -> bool:
	user = user or frappe.session.user
	return bool(
		ptype in ("read", "select", None)
		and (doc.user == user or is_envision_admin(user))
		and doc.board_message
		and frappe.has_permission("Board Message", "read", doc=doc.board_message, user=user)
	)


def get_permission_query_conditions(user=None, doctype=None) -> str:
	user = user or frappe.session.user
	scope = message_scope(user)
	condition = (
		f"`tabEnvision Board Read`.`board_message` in (select `name` from `tabBoard Message` where {scope})"
	)
	if not is_envision_admin(user):
		condition += f" and `tabEnvision Board Read`.`user` = {frappe.db.escape(user)}"
	return condition


def set_reads(names: list[str], at: datetime | None = None) -> None:
	"""Server-only. Callers supply permission-checked messages, never a user.

	Insert missing rows and update the batch together. The unique constraint
	also covers two tabs marking the same previously unopened thread.
	"""
	if not names:
		return
	user = frappe.session.user
	now = now_datetime()
	frappe.db.bulk_insert(
		READ,
		fields=[
			"name",
			"user",
			"board_message",
			"last_read_at",
			"owner",
			"creation",
			"modified_by",
			"modified",
		],
		values=(
			(frappe.generate_hash(length=10), user, name, at or now, user, now, user, now) for name in names
		),
		ignore_duplicates=True,
	)
	frappe.db.set_value(READ, {"user": user, "board_message": ("in", names)}, "last_read_at", at or now)


def delete_user_reads(doc, method=None) -> None:
	frappe.db.delete(READ, {"user": doc.name})
