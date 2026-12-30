"""Why Envision Inbox Snooze.

Notification Log has no snooze state, and Frappe's Reminder writes a new alert
rather than hiding and returning the same one. One row per user and log holds
only when the log returns: no copy of its content, so a deleted notification
never comes back.

- ``returns_at_utc`` in the future: pending, hidden from the Inbox.
- ``returns_at_utc`` in the past: returned, unread until read in Envision. Only
  then is the row removed.

Frappe stores local time without its offset, which names two moments in the
hour the clocks go back: a notification due then could return, hide and return
again. So what is due is decided in UTC. ``returns_at_local`` is the same moment
as Frappe would store it, only to sort beside Notification Log's ``creation``.

Which one it is follows from the clock alone (setu.api.inbox), so nothing has
to run at the return time for the Inbox to be right. Only push notifications
need a job (setu.push.deliver.push_returned): ``pushed_return_at_utc`` is the
return time it last handled. One that equals ``returns_at_utc`` is done, and a
new time is pushed again. A return the user makes themselves, by unsnoozing or
by an Undo to a time already past, counts as handled.

The row also keeps what the last change replaced, so an Undo names the change
and never sends a time of its own.

No role has permissions here: the only way in is setu.api.inbox, which checks
the notification is the session user's to see.
"""

from datetime import UTC, datetime, timedelta
from typing import NamedTuple
from zoneinfo import ZoneInfo

import frappe
from frappe.model.document import Document
from frappe.query_builder.utils import execute_query
from frappe.utils import get_system_timezone, now_datetime

SNOOZE = "Envision Inbox Snooze"

# How long a change can be undone: well past its toast, which waits while the
# pointer is on it.
UNDO_WINDOW = timedelta(minutes=10)


class EnvisionInboxSnooze(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		notification_log: DF.Link
		pushed_return_at_utc: DF.Datetime | None
		returns_at_local: DF.Datetime
		returns_at_utc: DF.Datetime
		undo_expires_at_utc: DF.Datetime | None
		undo_returns_at_utc: DF.Datetime | None
		undo_token: DF.Data | None
		user: DF.Link
	# end: auto-generated types


def on_doctype_update():
	# The log first: the Inbox joins on it, and deleting a log looks it up.
	frappe.db.add_unique(SNOOZE, ["notification_log", "user"], constraint_name="unique_log_user")
	frappe.db.add_index(SNOOZE, ["user", "returns_at_utc"])


class Snooze(NamedTuple):
	"""A stored snooze. Every time is UTC, without an offset."""

	name: str
	returns_at_utc: datetime
	undo_token: str | None
	undo_returns_at_utc: datetime | None
	undo_expires_at_utc: datetime | None


def utc_now() -> datetime:
	"""Now as the ``_utc`` fields store it: UTC, without an offset."""
	return datetime.now(UTC).replace(tzinfo=None)


def site_time(at_utc: datetime) -> datetime:
	"""A stored UTC time as Frappe stores local ones."""
	zone = ZoneInfo(get_system_timezone())
	return at_utc.replace(tzinfo=UTC).astimezone(zone).replace(tzinfo=None)


def set_snooze(log: str, at_utc: datetime) -> str | None:
	"""Server-only. Have the session user's ``log``, which the caller has
	checked and locked, return at ``at_utc``. Returns the token that undoes it,
	None when it already returns then.

	Inserted first and read after with a lock, which sees what another tab
	committed since this request began, not only what this one could see.
	"""
	user = frappe.session.user
	now = now_datetime()
	name = frappe.generate_hash(length=10)
	token = frappe.generate_hash(length=32)
	frappe.db.bulk_insert(
		SNOOZE,
		fields=[
			"name",
			"user",
			"notification_log",
			"returns_at_utc",
			"returns_at_local",
			"undo_token",
			"undo_expires_at_utc",
			"owner",
			"creation",
			"modified_by",
			"modified",
		],
		values=[
			(
				name,
				user,
				log,
				at_utc,
				site_time(at_utc),
				token,
				utc_now() + UNDO_WINDOW,
				user,
				now,
				user,
				now,
			)
		],
		ignore_duplicates=True,
	)
	row = locked_snooze(log)
	if row is None or row.name == name:
		return token
	return move_snooze(row, at_utc)


def move_snooze(row: Snooze, at_utc: datetime, *, by_hand: bool = False) -> str | None:
	"""Change when a locked snooze returns, keeping the time it had for an
	undo. ``by_hand``: the user is bringing it back now, so that return is not
	pushed. Returns the undo's token, None when nothing changes."""
	if row.returns_at_utc == at_utc:
		return None
	token = frappe.generate_hash(length=32)
	values = {
		"returns_at_utc": at_utc,
		"returns_at_local": site_time(at_utc),
		"undo_token": token,
		"undo_returns_at_utc": row.returns_at_utc,
		"undo_expires_at_utc": utc_now() + UNDO_WINDOW,
	}
	if by_hand:
		values["pushed_return_at_utc"] = at_utc
	frappe.db.set_value(SNOOZE, row.name, values)
	return token


def can_undo(row: Snooze, token: str) -> bool:
	"""Whether ``token`` names the last change to a locked snooze, and in time."""
	return (
		bool(token)
		and row.undo_token == token
		and row.undo_expires_at_utc is not None
		and row.undo_expires_at_utc > utc_now()
	)


def restore_snooze(row: Snooze) -> None:
	"""Put a locked snooze back as it was before its last change, once."""
	previous = row.undo_returns_at_utc
	if previous is None:
		frappe.db.delete(SNOOZE, {"name": row.name})
		return
	values = {
		"returns_at_utc": previous,
		"returns_at_local": site_time(previous),
		"undo_token": None,
		"undo_returns_at_utc": None,
		"undo_expires_at_utc": None,
	}
	if previous <= utc_now():
		# Back at once, by the user's own hand. That return may have been pushed
		# before a later one replaced its mark, so it must not go out again.
		values["pushed_return_at_utc"] = previous
	frappe.db.set_value(SNOOZE, row.name, values)


def locked_snooze(log: str) -> Snooze | None:
	"""The session user's snooze of ``log`` as it is now, locked until the
	commit, so a change decided on it cannot overwrite another tab's."""
	Table = frappe.qb.DocType(SNOOZE)
	rows = execute_query(
		frappe.qb.from_(Table)
		.select(*(Table[field] for field in Snooze._fields))
		.where((Table.notification_log == log) & (Table.user == frappe.session.user))
		.for_update()
	)
	return Snooze(*rows[0]) if rows else None


def delete_log_snoozes(doc, method=None) -> None:
	"""A deleted Notification Log takes its snooze with it."""
	frappe.db.delete(SNOOZE, {"notification_log": doc.name})


def delete_user_snoozes(doc, method=None) -> None:
	frappe.db.delete(SNOOZE, {"user": doc.name})


def sweep_orphans() -> None:
	"""Daily: Log Settings and Board Message deletes remove Notification Logs
	in bulk, without document events. Their snoozes already show nowhere."""
	Table = frappe.qb.DocType(SNOOZE)
	Log = frappe.qb.DocType("Notification Log")
	orphans: list[str] = (
		frappe.qb.from_(Table)
		.left_join(Log)
		.on(Log.name == Table.notification_log)
		.select(Table.name)
		.where(Log.name.isnull())
		.run(pluck=True)
	)
	if orphans:
		frappe.db.delete(SNOOZE, {"name": ("in", orphans)})
