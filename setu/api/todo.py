from zoneinfo import ZoneInfo

import frappe
from frappe import _
from frappe.utils import add_to_date, get_datetime, get_system_timezone, now_datetime

from setu.api.milestone import as_date
from setu.api.timeline import timestamp

# Personal todos ("My todos"): one person's private checklist, unrelated to
# any Project or Task. Privacy is enforced on the Envision Todo DocType
# (has_permission and get_permission_query_conditions in hooks.py), and inline
# description images run through setu.api.media via doc_events.

TODO_FIELDS = [
	"name",
	"title",
	"description",
	"start_date",
	"end_date",
	"is_done",
	"completed_on",
	"creation",
	"modified",
]

# Done todos stay visible for a week so the Done group shows "N this week".
DONE_WINDOW_DAYS = 7


@frappe.whitelist()
def list_todos() -> list[dict]:
	"""The signed-in user's open todos plus those completed in the last 7 days."""
	frappe.has_permission("Envision Todo", "read", throw=True)
	user = frappe.session.user
	cutoff = add_to_date(now_datetime(), days=-DONE_WINDOW_DAYS)

	open_rows = frappe.get_list(
		"Envision Todo",
		filters={"owner": user, "is_done": 0},
		fields=TODO_FIELDS,
		order_by="end_date asc, creation asc",
		limit_page_length=0,
	)
	done_rows = frappe.get_list(
		"Envision Todo",
		filters={"owner": user, "is_done": 1, "completed_on": [">=", cutoff]},
		fields=TODO_FIELDS,
		order_by="completed_on desc, modified desc",
		limit_page_length=0,
	)
	return [todo_detail(row) for row in [*open_rows, *done_rows]]


@frappe.whitelist()
def get_todo(name: str) -> dict:
	"""One personal todo, after the owner-only permission check."""
	return todo_detail(todo_doc(name, "read").as_dict())


@frappe.whitelist(methods=["POST"])
def create_todo(
	title: str,
	description: str | None = None,
	start_date: str | None = None,
	end_date: str | None = None,
) -> dict:
	"""Create a personal todo for the signed-in user."""
	frappe.has_permission("Envision Todo", "create", throw=True)
	doc = frappe.new_doc("Envision Todo")
	doc.title = title
	doc.description = (description or "").strip()
	doc.start_date = start_date or None
	doc.end_date = end_date or None
	doc.insert()
	return todo_detail(doc.as_dict())


@frappe.whitelist(methods=["POST"])
def update_todo(
	name: str,
	title: str | None = None,
	description: str | None = None,
	start_date: str | None = None,
	end_date: str | None = None,
	modified: str | None = None,
) -> dict:
	"""Save what changed on a personal todo.

	``None`` (not sent) leaves a field as it is; ``""`` clears optional fields
	(description, start_date, end_date). When ``modified`` is sent (e.g. on a
	description save), refuse the write if the todo changed elsewhere since the
	caller loaded it.
	"""
	doc = todo_doc(name, "write")
	if modified is not None and not _same_timestamp(doc.modified, modified):
		frappe.throw(
			_("This todo was changed elsewhere. Reload or choose which version to keep."),
			frappe.TimestampMismatchError,
		)

	if title is not None:
		doc.title = title
	if description is not None:
		doc.description = description.strip()
	if start_date is not None:
		doc.start_date = start_date or None
	if end_date is not None:
		doc.end_date = end_date or None

	if any(value is not None for value in (title, description, start_date, end_date)):
		doc.save()
	return todo_detail(doc.as_dict())


@frappe.whitelist(methods=["POST"])
def set_done(name: str, done: bool | int | str) -> dict:
	"""Mark a personal todo done or open (used by both ticking and Undo).

	The row is locked (``SELECT ... FOR UPDATE`` on its primary key) before it
	is read, so a tick and an Undo arriving together run one after the other:
	the second reads what the first saved instead of an older ``modified``,
	which would fail ``check_if_latest`` with a TimestampMismatchError.
	"""
	doc = todo_doc(name, "write", for_update=True)
	doc.is_done = 1 if _as_bool(done) else 0
	doc.save()
	return todo_detail(doc.as_dict())


@frappe.whitelist(methods=["POST"])
def delete_todo(name: str) -> dict:
	"""Permanently delete a personal todo."""
	doc = todo_doc(name, "delete")
	title = doc.title
	frappe.delete_doc("Envision Todo", name, delete_permanently=True)
	return {"name": name, "title": title}


def todo_doc(name: str, ptype: str = "read", for_update: bool = False):
	"""The Envision Todo, after the owner-only permission check.

	``for_update`` locks the row until the request's transaction ends, for a
	write that must not interleave with another on the same todo. The check
	runs first, so only the owner can take the lock; the row is then read
	again under it, so the write starts from the last committed version.
	"""
	doc = frappe.get_doc("Envision Todo", name)
	doc.check_permission(ptype)
	if for_update:
		doc = frappe.get_doc("Envision Todo", name, for_update=True)
	return doc


def todo_detail(data: dict) -> dict:
	"""Shape shared by list_todos, get_todo, create_todo, update_todo and set_done.
	Takes a plain dict: pass ``doc.as_dict()`` for a Document."""
	return {
		"name": data["name"],
		"title": data["title"],
		"description": data.get("description") or "",
		"start_date": as_date(data.get("start_date")),
		"end_date": as_date(data.get("end_date")),
		"is_done": bool(data.get("is_done")),
		"completed_on": timestamp(data["completed_on"]) if data.get("completed_on") else None,
		"creation": timestamp(data["creation"]),
		"modified": timestamp(data["modified"]),
	}


def _as_bool(value: bool | int | str) -> bool:
	if isinstance(value, bool):
		return value
	if isinstance(value, int):
		return bool(value)
	if isinstance(value, str):
		return value.strip().lower() in ("1", "true", "yes")
	return False


def _same_timestamp(actual, expected: str) -> bool:
	current = timestamp(actual)
	if expected == current:
		return True
	try:
		tz = ZoneInfo(get_system_timezone())
		actual_dt = get_datetime(actual).replace(tzinfo=tz)
		expected_dt = get_datetime(expected)
		if expected_dt.tzinfo is None:
			expected_dt = expected_dt.replace(tzinfo=tz)
		else:
			expected_dt = expected_dt.astimezone(tz)
		return actual_dt == expected_dt
	except Exception:
		return False
