"""Layer 2 permission hooks on ERPNext's Project and Task (hooks.py).

Envision projects (``envision_enabled = 1``) and their Tasks are open to
Envision Administrators and Administrator, and to the project's members
(``setu.access.can_access_project``). Only admins create Envision projects
and delete Envision projects, Tasks and Milestones.

Projects and Tasks outside Envision keep their ERPNext rules: these hooks
let them through only on what a role other than the Envision roles grants
(``has_non_envision_role_permission``), so the Envision roles' own Project
and Task permissions (``setu.setup.permissions``) never reach them.

Frappe runs every app's ``has_permission`` and ``permission_query_conditions``
hook and combines them, so these can only narrow what roles grant. A DocShare
would widen it again (Frappe grants shared documents after a hook denies), so
``validate_project_share`` refuses shares that would bypass membership.
"""

import frappe
from frappe import _
from frappe.query_builder import Criterion

from setu.access import (
	can_access_project,
	has_envision_role,
	has_non_envision_role_permission,
	is_envision_admin,
	is_envision_enabled,
	member_projects,
)

# Envision records that belong to a Project. Any of them makes the Project
# Envision-managed for deletion, even with ``envision_enabled`` off.
ENVISION_PROJECT_RECORDS = (
	"Envision Module",
	"Envision Link",
	"Board Message",
	"Envision View",
	"Envision GitHub Project Settings",
	"Envision Project Member",
)

# Records whose access follows their project's; a DocShare on any of them
# must not open it to someone who cannot open the project.
PROJECT_SCOPED_DOCTYPES = ("Task", "Envision Module", "Envision Link", "Board Message")


def is_envision_project(doc) -> bool:
	"""Whether a Project is Envision's: enabled, or holding Envision records."""
	if doc.get("envision_enabled"):
		return True
	return has_envision_records(doc.name)


def has_envision_records(project: str | None) -> bool:
	if not project:
		return False
	return any(frappe.db.exists(doctype, {"project": project}) for doctype in ENVISION_PROJECT_RECORDS)


def has_project_permission(doc, ptype: str = "read", user: str | None = None) -> bool:
	"""Project ``has_permission`` hook: True lets Frappe go on checking role
	permissions; any falsey return denies."""
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	if doc.get("envision_enabled"):
		if ptype in ("create", "delete") or doc.is_new():
			return is_envision_admin(user)
		return can_access_project(doc.name, user)
	if ptype == "delete" and is_envision_project(doc):
		return is_envision_admin(user)
	return has_non_envision_role_permission("Project", ptype, user)


def has_task_permission(doc, ptype: str = "read", user: str | None = None) -> bool:
	"""Task ``has_permission`` hook: a Task follows its project's access,
	and only admins delete a Task of an Envision project."""
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	project = doc.get("project")
	if is_envision_enabled(project):
		if ptype == "delete":
			return is_envision_admin(user)
		return can_access_project(project, user)
	if ptype == "delete" and has_envision_records(project):
		return is_envision_admin(user)
	return has_non_envision_role_permission("Task", ptype, user)


def get_project_permission_query_conditions(user: str | None = None, doctype: str | None = None) -> str:
	"""Project lists (Desk, REST, reports, ``get_list``) show the same
	projects as ``has_project_permission`` opens."""
	user = user or frappe.session.user
	if user == "Administrator":
		return ""
	non_envision = non_envision_list_condition("Project", user)
	envision = envision_projects_condition(user)
	if non_envision == "1=1" and envision is None:
		return ""
	return (
		f"((coalesce(`tabProject`.`envision_enabled`, 0)=0 and {non_envision})"
		f" or (`tabProject`.`envision_enabled`=1 and {envision or '1=1'}))"
	)


def get_task_permission_query_conditions(user: str | None = None, doctype: str | None = None) -> str:
	"""Task lists show the same Tasks as ``has_task_permission`` opens: those
	of the user's Envision projects, and Tasks outside Envision as their
	ERPNext roles allow."""
	user = user or frappe.session.user
	if user == "Administrator":
		return ""
	non_envision = non_envision_list_condition("Task", user)
	envision = envision_projects_condition(user)
	if non_envision == "1=1" and envision is None:
		return ""
	envision_names = "select `name` from `tabProject` where `envision_enabled`=1"
	if envision is not None:
		envision_names += f" and {envision}"
	outside_envision = (
		"(coalesce(`tabTask`.`project`, '')=''"
		" or `tabTask`.`project` not in (select `name` from `tabProject` where `envision_enabled`=1))"
	)
	return f"(({outside_envision} and {non_envision}) or `tabTask`.`project` in ({envision_names}))"


def envision_projects_condition(user: str) -> str | None:
	"""Which Envision projects ``user`` may list, as a condition on
	``tabProject``: None for all of them (admins), else its members'."""
	if is_envision_admin(user):
		return None
	projects = member_projects(user) if has_envision_role(user) else frozenset()
	if not projects:
		return "1=0"
	names = ", ".join(frappe.db.escape(project) for project in sorted(projects))
	return f"`tabProject`.`name` in ({names})"


def non_envision_list_condition(doctype: str, user: str) -> str:
	"""Whether ``user`` may list Projects or Tasks outside Envision: ``1=1``
	or ``1=0``.

	A list query cannot tell a Link-field search (``select``) from a full read,
	and the Envision roles grant ``read``, which makes Frappe return every
	field. So for a user holding an Envision role, only another role's
	``read`` opens these rows: a select-only role (Employee, Accounts User,
	Sales User and the like) no longer lets them pick non-Envision projects or
	tasks in Link fields, until they get Projects User or another read rule.
	Users without an Envision role keep exactly what their roles give.
	"""
	if has_envision_role(user):
		allowed = has_non_envision_role_permission(doctype, "read", user)
	else:
		allowed = has_non_envision_role_permission(doctype, "select", user)
	return "1=1" if allowed else "1=0"


def guard_project_move(doc, method=None) -> None:
	"""``validate`` hook for Task, Envision Module, Envision Link and Board
	Message: a record leaves an Envision project only for someone who can open
	that project.

	Frappe checks ``write`` on the values being saved, and ``frappe.client.set_value``
	loads a record without checking it first. So without this, a member of one
	project could set ``project`` on another project's record, by name alone,
	and pull it into their own. The refusal names neither project.
	"""
	if doc.is_new() or doc.flags.ignore_permissions or not doc.has_value_changed("project"):
		return
	before = doc.get_doc_before_save()
	source = before.get("project") if before else None
	if is_envision_enabled(source) and not can_access_project(source):
		frappe.throw(_("You cannot move this record to another project."), frappe.PermissionError)


# Shares ---------------------------------------------------------------------


def share_project(doctype: str | None, name: str | None) -> str | None:
	"""The Envision project a shared record belongs to, or None."""
	if not doctype or not name:
		return None
	if doctype == "Project":
		project = name
	elif doctype in PROJECT_SCOPED_DOCTYPES:
		project = frappe.db.get_value(doctype, name, "project")
	else:
		return None
	return project if is_envision_enabled(project) else None


def validate_project_share(doc, method=None) -> None:
	"""DocShare ``validate`` hook: an Envision project, or a record in one,
	is shared only with people who can open the project anyway.

	Frappe grants a shared document even after a permission hook denies it,
	so a share would otherwise open the project to a non-member. Assigning a
	member never needs a share: members already have permission.
	"""
	if frappe.flags.in_install or frappe.flags.in_migrate or frappe.flags.in_patch:
		return
	project = share_project(doc.share_doctype, doc.share_name)
	if not project:
		return
	if doc.everyone or not doc.user or not can_access_project(project, doc.user):
		frappe.throw(
			_("Records in an Envision project can only be shared with the project's members."),
			frappe.PermissionError,
		)


def project_shares(projects, user: str | None = None) -> list[frappe._dict]:
	"""DocShares on ``projects`` and the records in them (``PROJECT_SCOPED_DOCTYPES``),
	optionally only ``user``'s. ``projects`` is a list of names or a subquery."""
	Share = frappe.qb.DocType("DocShare")
	fields = (Share.name, Share.user, Share.everyone)
	# Criterion.all does not skip a None term, so the user filter is added only when given.
	user_filter = [Share.user == user] if user else []

	queries = [
		frappe.qb.from_(Share)
		.select(*fields)
		.where(
			Criterion.all([Share.share_doctype == "Project", Share.share_name.isin(projects), *user_filter])
		)
	]
	for doctype in PROJECT_SCOPED_DOCTYPES:
		Record = frappe.qb.DocType(doctype)
		queries.append(
			frappe.qb.from_(Share)
			.inner_join(Record)
			.on(Record.name == Share.share_name)
			.select(*fields)
			.where(
				Criterion.all([Share.share_doctype == doctype, Record.project.isin(projects), *user_filter])
			)
		)
	rows: list[frappe._dict] = []
	for query in queries:
		rows.extend(query.run(as_dict=True))
	return rows


def delete_shares(names: list[str]) -> None:
	"""Delete DocShares as the system: whoever triggers the clean-up may lack
	"share" on the record."""
	for name in names:
		frappe.delete_doc("DocShare", name, ignore_permissions=True, flags={"ignore_share_permission": True})
