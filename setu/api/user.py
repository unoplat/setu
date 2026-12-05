import frappe
from frappe.desk.search import get_users_for_mentions
from frappe.utils import cint

from setu.access import envision_endpoint, member_users

MAX_ASSIGNEES_LIMIT = 200
MAX_MENTIONS_PAGE_LENGTH = 20


@frappe.whitelist()
@envision_endpoint("user")
def list_assignees(limit: int = 100) -> list[dict]:
	"""Envision members a milestone, module or task can be assigned to (D8).

	Only enabled System Users who hold an Envision role (plus Administrator)
	are offered, and only name and avatar are returned — never contact details.
	"""
	members = member_users(include_admin_account=True)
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
def search_mentions(search_term: str = "", page_length: int = 10) -> list[dict]:
	"""Envision members who can be ``@mentioned`` in comments (D8).

	Matches Frappe's ``get_names_for_mentions`` contract (``allowed_in_mentions``
	on, enabled System User, excluding Administrator/Guest), narrowed to
	Envision members.
	"""
	term = (search_term or "").strip().lower()
	if not term:
		return []
	members = set(member_users(include_admin_account=False))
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
