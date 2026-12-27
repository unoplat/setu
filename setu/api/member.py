"""Project members (Layer 2): who may open an Envision project.

Envision Administrators add and remove members; anyone who can open the
project sees who its members are. Administrators open every project, so they
are never members and never listed. Each membership is an Envision Project
Member record, whose controller tells the user's tabs (``MEMBERSHIP_EVENT``)
and removes their shares as they leave, from here or from Desk.
"""

import frappe
from frappe import _
from frappe.query_builder.functions import Count
from frappe.utils import cint

from setu.access import (
	ENVISION_ADMIN,
	ENVISION_USER,
	PROJECT_MEMBER,
	clear_member_projects_cache,
	envision_admin_users,
	envision_endpoint,
	is_envision_admin,
	is_listed_member,
)
from setu.api.timeline import people_details, timestamp
from setu.envision.doctype.envision_project_member.envision_project_member import (
	validate_member_candidate,
)
from setu.github.bot import BOT_USER

MAX_CANDIDATES = 50


@frappe.whitelist(methods=["GET"])
@envision_endpoint("user")
def list_members(project: str) -> dict:
	"""The project's members, first added first, and whether this user may
	change them. Each row: user id, full name, avatar, who added them and
	when; no other contact details."""
	frappe.get_doc("Project", project).check_permission("read")
	return members_payload(project)


@frappe.whitelist(methods=["GET"])
@envision_endpoint("user")
def list_administrators() -> list[dict]:
	"""Envision Administrators, for the read-only list in Settings, so everyone
	knows whom to ask for access. Name and avatar only, as ``list_assignees``;
	the built-in Administrator account is left out."""
	admins = envision_admin_users()
	people = people_details(set(admins))
	rows = [
		{
			"user": user,
			"full_name": (people.get(user) or {}).get("full_name") or user,
			"user_image": (people.get(user) or {}).get("user_image"),
		}
		for user in admins
	]
	return sorted(rows, key=lambda row: row["full_name"].casefold())


@frappe.whitelist(methods=["GET"])
@envision_endpoint("admin")
def list_member_candidates(project: str, search_term: str = "", limit: int = 20) -> list[dict]:
	"""Envision users who could join the project: enabled System Users holding
	Envision User, not members yet and not administrators."""
	envision_project(project)
	User = frappe.qb.DocType("User")
	HasRole = frappe.qb.DocType("Has Role")
	Member = frappe.qb.DocType(PROJECT_MEMBER)
	admins = (
		frappe.qb.from_(HasRole)
		.select(HasRole.parent)
		.where((HasRole.parenttype == "User") & (HasRole.role == ENVISION_ADMIN))
	)
	members = frappe.qb.from_(Member).select(Member.user).where(Member.project == project)
	query = (
		frappe.qb.from_(User)
		.inner_join(HasRole)
		.on((HasRole.parent == User.name) & (HasRole.parenttype == "User"))
		.select(User.name, User.full_name, User.user_image)
		.distinct()
		.where(
			(User.enabled == 1)
			& (User.user_type == "System User")
			& (User.name.notin(["Administrator", "Guest", BOT_USER]))
			& (HasRole.role == ENVISION_USER)
			& (User.name.notin(admins))
			& (User.name.notin(members))
		)
		.orderby(User.full_name)
		.limit(min(max(cint(limit) or 20, 1), MAX_CANDIDATES))
	)
	term = (search_term or "").strip()
	if term:
		pattern = f"%{term}%"
		query = query.where(User.name.like(pattern) | User.full_name.like(pattern))
	return query.run(as_dict=True)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("admin")
def add_members(project: str, users: list[str] | str) -> dict:
	"""Add people to the project. Someone already a member is skipped, so
	sending the same people again changes nothing."""
	envision_project(project)
	wanted = clean_users(users)
	existing = {
		user.casefold() for user in frappe.get_all(PROJECT_MEMBER, filters={"project": project}, pluck="user")
	}
	for user in wanted:
		if user.casefold() in existing:
			continue
		validate_member_candidate(user)
		doc = frappe.new_doc(PROJECT_MEMBER)
		doc.project = project
		doc.user = user
		doc.insert()
		existing.add(user.casefold())
	return members_payload(project)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("admin")
def remove_member(project: str, user: str) -> dict:
	"""Remove someone from the project: they can no longer open it, and they
	are unassigned from its tasks and milestones and stop leading it or its modules
	(``unassign_from_project``). Their comments stay. Removing someone who is
	not a member changes nothing."""
	envision_project(project)
	name = frappe.db.get_value(PROJECT_MEMBER, {"project": project, "user": user})
	if name:
		frappe.delete_doc(PROJECT_MEMBER, name)
	return members_payload(project)


@frappe.whitelist(methods=["GET"])
@envision_endpoint("admin")
def get_member_removal_impact(project: str, user: str) -> dict:
	"""How many open Tasks in the project the person is assigned, which
	removing them unassigns, for the confirm before removing them."""
	envision_project(project)
	ToDo = frappe.qb.DocType("ToDo")
	Task = frappe.qb.DocType("Task")
	rows = (
		frappe.qb.from_(ToDo)
		.inner_join(Task)
		.on(Task.name == ToDo.reference_name)
		.select(Count(Task.name).distinct())
		.where(
			(ToDo.reference_type == "Task")
			& (ToDo.allocated_to == user)
			& (ToDo.status == "Open")
			& (Task.project == project)
			& (Task.status.notin(["Completed", "Cancelled"]))
		)
		.run()
	)
	return {"open_task_count": rows[0][0] if rows else 0}


def envision_project(project: str) -> None:
	"""The project must exist and be an Envision one. Checked after the
	admin gate, so naming the problem reveals nothing to others."""
	if not project or not frappe.db.exists("Project", project):
		frappe.throw(_("Project {0} not found").format(project), frappe.DoesNotExistError)
	if not frappe.db.get_value("Project", project, "envision_enabled"):
		frappe.throw(_("Only Envision projects have members."), frappe.ValidationError)


def clean_users(users: list[str] | str) -> list[str]:
	"""A list of user names, or one sent as JSON, trimmed and without repeats."""
	values = users
	if isinstance(users, str):
		try:
			values = frappe.parse_json(users)
		except ValueError:
			values = [users]
		if isinstance(values, str):
			values = [values]
	if not isinstance(values, list | tuple) or not all(isinstance(user, str) for user in values):
		frappe.throw(_("Users must be a list of users."), frappe.ValidationError)
	return list(dict.fromkeys(user.strip() for user in values if user.strip()))


def members_payload(project: str) -> dict:
	rows = frappe.get_all(
		PROJECT_MEMBER,
		filters={"project": project},
		fields=["user", "owner", "creation"],
		order_by="creation asc",
	)
	# Admins open every project and disabled or role-less users open none, so
	# their stored rows are not shown (``is_listed_member``).
	rows = [row for row in rows if is_listed_member(row.user)]
	people = people_details({row.user for row in rows} | {row.owner for row in rows})
	members = []
	for row in rows:
		person = people.get(row.user) or {}
		added_by = people.get(row.owner) or {}
		members.append(
			{
				"user": row.user,
				"full_name": person.get("full_name") or row.user,
				"user_image": person.get("user_image"),
				"added_by": row.owner,
				"added_by_name": added_by.get("full_name") or row.owner,
				"added_on": timestamp(row.creation),
			}
		)
	return {"members": members, "can_manage": is_envision_admin()}


def delete_project_members(project: str) -> None:
	"""Remove a project's memberships as the project itself is deleted, from
	its ``on_trash`` guard, before Frappe checks for linked records."""
	for name in frappe.get_all(PROJECT_MEMBER, filters={"project": project}, pluck="name"):
		frappe.delete_doc(PROJECT_MEMBER, name, ignore_permissions=True)


def delete_user_memberships(doc, method=None) -> None:
	"""User ``on_trash``: a deleted user's memberships go with them, so they
	never block deleting the user."""
	for name in frappe.get_all(PROJECT_MEMBER, filters={"user": doc.name}, pluck="name"):
		frappe.delete_doc(PROJECT_MEMBER, name, ignore_permissions=True)


def clear_member_cache_on_rename(
	doc, method=None, old: str | None = None, new: str | None = None, merge=False
):
	"""User and Project ``after_rename``: Frappe moved the Link fields; this
	request's copy of member projects still holds the old names."""
	clear_member_projects_cache()
