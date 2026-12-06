from zoneinfo import ZoneInfo

import frappe
from frappe import _
from frappe.query_builder.functions import Count
from frappe.utils import add_to_date, get_datetime, get_system_timezone, now_datetime

from setu.access import envision_endpoint
from setu.api.milestone import as_date
from setu.api.timeline import timestamp

# Personal todos ("My todos"): one person's private checklist, unrelated to
# any Project or Task. Privacy is enforced on the Envision Todo DocType
# (has_permission and get_permission_query_conditions in hooks.py), and inline
# description images run through setu.api.media via doc_events.

TODO_FIELDS = [
	"name",
	"title",
	"todo_list",
	"description",
	"start_date",
	"end_date",
	"is_done",
	"completed_on",
	"creation",
	"modified",
]

TODO_LIST_FIELDS = [
	"name",
	"title",
	"notes",
	"creation",
	"modified",
]

# Done todos stay visible for a week so the Done group shows "N this week".
DONE_WINDOW_DAYS = 7


@frappe.whitelist()
@envision_endpoint("user")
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
@envision_endpoint("user")
def get_todo(name: str) -> dict:
	"""One personal todo, after the owner-only permission check."""
	return todo_detail(todo_doc(name, "read").as_dict())


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def create_todo(
	title: str,
	description: str | None = None,
	start_date: str | None = None,
	end_date: str | None = None,
	todo_list: str | None = None,
) -> dict:
	"""Create a personal todo for the signed-in user."""
	frappe.has_permission("Envision Todo", "create", throw=True)
	doc = frappe.new_doc("Envision Todo")
	doc.title = title
	doc.todo_list = todo_list or None
	doc.description = (description or "").strip()
	doc.start_date = start_date or None
	doc.end_date = end_date or None
	doc.insert()
	return todo_detail(doc.as_dict())


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_todo(
	name: str,
	title: str | None = None,
	description: str | None = None,
	start_date: str | None = None,
	end_date: str | None = None,
	todo_list: str | None = None,
	modified: str | None = None,
) -> dict:
	"""Save what changed on a personal todo.

	``None`` (not sent) leaves a field as it is; ``""`` clears optional fields
	(description, start_date, end_date, todo_list). When ``modified`` is sent
	(e.g. on a description save), refuse the write if the todo changed
	elsewhere since the caller loaded it.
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
	if todo_list is not None:
		doc.todo_list = todo_list or None

	if any(value is not None for value in (title, description, start_date, end_date, todo_list)):
		doc.save()
	return todo_detail(doc.as_dict())


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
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
@envision_endpoint("user")
def delete_todo(name: str) -> dict:
	"""Permanently delete a personal todo."""
	doc = todo_doc(name, "delete")
	title = doc.title
	frappe.delete_doc("Envision Todo", name, delete_permanently=True)
	return {"name": name, "title": title}


# Personal todo lists ---------------------------------------------------------


@frappe.whitelist()
@envision_endpoint("user")
def list_todo_lists() -> list[dict]:
	"""The signed-in user's personal todo lists with all-time open/done counts."""
	frappe.has_permission("Envision Todo List", "read", throw=True)
	user = frappe.session.user
	rows = frappe.get_list(
		"Envision Todo List",
		filters={"owner": user},
		fields=TODO_LIST_FIELDS,
		order_by="creation asc",
		limit_page_length=0,
	)
	counts = _list_counts_for_user(user)
	return [todo_list_detail(row, *counts.get(row["name"], (0, 0))) for row in rows]


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def create_todo_list(title: str, notes: str | None = None) -> dict:
	"""Create a personal todo list for the signed-in user."""
	frappe.has_permission("Envision Todo List", "create", throw=True)
	doc = frappe.new_doc("Envision Todo List")
	doc.title = title
	doc.notes = (notes or "").strip()
	doc.insert()
	return todo_list_detail(doc.as_dict(), 0, 0)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_todo_list(
	name: str,
	title: str | None = None,
	notes: str | None = None,
) -> dict:
	"""Rename a personal todo list or update its optional notes."""
	doc = todo_list_doc(name, "write")
	if title is not None:
		doc.title = title
	if notes is not None:
		doc.notes = notes.strip()
	if title is not None or notes is not None:
		doc.save()
	open_count, done_count = _list_counts_for_user(doc.owner, name).get(name, (0, 0))
	return todo_list_detail(doc.as_dict(), open_count, done_count)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_todo_list(name: str) -> dict:
	"""Permanently delete a personal todo list and every todo inside it."""
	doc = todo_list_doc(name, "delete")
	title = doc.title
	todo_names = frappe.get_list(
		"Envision Todo",
		filters={"owner": doc.owner, "todo_list": name},
		pluck="name",
		limit_page_length=0,
	)
	for todo_name in todo_names:
		frappe.delete_doc("Envision Todo", todo_name, delete_permanently=True)
	frappe.delete_doc("Envision Todo List", name, delete_permanently=True)
	return {"name": name, "title": title, "deleted_todos": len(todo_names)}


def todo_list_doc(name: str, ptype: str = "read"):
	"""The Envision Todo List, after the owner-only permission check."""
	doc = frappe.get_doc("Envision Todo List", name)
	doc.check_permission(ptype)
	return doc


def _list_counts_for_user(user: str, list_name: str | None = None) -> dict[str, tuple[int, int]]:
	"""Return ``{list_name: (open_count, done_count)}`` across all todos for ``user``."""
	todo = frappe.qb.DocType("Envision Todo")
	query = (
		frappe.qb.from_(todo)
		.select(todo.todo_list, todo.is_done, Count("*").as_("cnt"))
		.where(todo.owner == user)
	)
	if list_name is not None:
		query = query.where(todo.todo_list == list_name)
	else:
		query = query.where(todo.todo_list.isnotnull() & (todo.todo_list != ""))
	rows = query.groupby(todo.todo_list, todo.is_done).run(as_dict=True)
	counts: dict[str, list[int]] = {}
	for row in rows:
		bucket = counts.setdefault(row["todo_list"], [0, 0])
		if row["is_done"]:
			bucket[1] += int(row["cnt"] or 0)
		else:
			bucket[0] += int(row["cnt"] or 0)
	return {name: (vals[0], vals[1]) for name, vals in counts.items()}


def todo_list_detail(data: dict, open_count: int = 0, done_count: int = 0) -> dict:
	"""Shape shared by list_todo_lists, create_todo_list, and update_todo_list."""
	return {
		"name": data["name"],
		"title": data["title"],
		"notes": data.get("notes") or "",
		"open_count": open_count,
		"done_count": done_count,
		"total_count": open_count + done_count,
		"creation": timestamp(data["creation"]),
		"modified": timestamp(data["modified"]),
	}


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
		"todo_list": data.get("todo_list") or None,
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
