import frappe
from frappe.desk.search import get_users_for_mentions
from frappe.utils import cint

from setu.access import colleague_users, envision_endpoint, project_users

MAX_ASSIGNEES_LIMIT = 200
MAX_MENTIONS_PAGE_LENGTH = 20


def pickable_users(project: str | None) -> list[str]:
	"""Who the pickers offer (Layer 2).

	With ``project``: the people who can open it (its members and Envision
	Administrators), after checking the caller can open it too. Without (My
	tasks, where a task's project is not known up front): the caller's
	colleagues, so the list never reveals who works on projects they cannot
	open. The server validates the final choice against the record's project.
	"""
	if project:
		frappe.get_doc("Project", project).check_permission("read")
		return project_users(project)
	return colleague_users()


@frappe.whitelist()
@envision_endpoint("user")
def list_assignees(limit: int = 100, project: str | None = None) -> list[dict]:
	"""Envision members a milestone, module or task can be assigned to (D8).

	Only enabled System Users who can open the project (plus Administrator)
	are offered, and only name and avatar are returned — never contact details.
	"""
	members = pickable_users(project)
	if not members:
		return []
	return frappe.get_all(
		"User",
		filters={"name": ["in", members], "enabled": 1, "user_type": "System User"},
		fields=["name", "full_name", "user_image"],
		order_by="full_name asc",
		limit=min(max(cint(limit) or 100, 1), MAX_ASSIGNEES_LIMIT),
	)


@frappe.whitelist()
@envision_endpoint("user")
def search_mentions(search_term: str = "", page_length: int = 10, project: str | None = None) -> list[dict]:
	"""Envision members who can be ``@mentioned`` in comments (D8).

	Matches Frappe's ``get_names_for_mentions`` contract (``allowed_in_mentions``
	on, enabled System User, excluding Administrator/Guest), narrowed to the
	people who can open ``project`` (see ``pickable_users``).
	"""
	term = (search_term or "").strip().lower()
	if not term:
		return []
	members = set(pickable_users(project))
	members.discard("Administrator")
	if not members:
		return []
	limit = min(max(cint(page_length) or 10, 1), MAX_MENTIONS_PAGE_LENGTH)
	rows = frappe.cache.get_value("users_for_mentions", get_users_for_mentions) or []
	matches = [
		{"id": row["id"], "value": row.get("value") or row["id"]}
		for row in rows
		if row["id"] in members and (term in (row.get("value") or "").lower() or term in row["id"].lower())
	]
	matches.sort(key=lambda item: item["value"].casefold())
	return matches[:limit]
