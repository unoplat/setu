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
	has_envision_access,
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
	# Same rule as ``can_access_project``: someone who keeps an Envision role
	# but lost Envision access (disabled, made a Website User) lists nothing.
	projects = member_projects(user) if has_envision_access(user) else frozenset()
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
	# Frappe applies shares *after* permission hooks. Read markers and
	# board attachments must never acquire independent audiences.
	if doc.share_doctype == "Envision Board Read" or is_board_reference(doc.share_doctype, doc.share_name):
		frappe.throw(_("This record cannot be shared separately from its message."), frappe.PermissionError)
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


# References from other records ----------------------------------------------
#
# Frappe shows the title of a linked record without a permission check (Desk's
# link titles, ``fetch_from`` fields copied on save). So a record that points
# at an Envision project, or a record in one, would reveal its title to whoever
# can open the pointing record. The routes any internal user has are refused
# here: a ToDo, a Timesheet row and a Task dependency may point only at what
# the user can open. Frappe still shows titles of links that already exist on
# records the user can open (PRODUCT.md, "What Desk still shows").

REFERENCE_REFUSED = "You can only link to records in projects you can open."


def acting_as_system() -> bool:
	"""Install, migrate, Administrator and GitHub sync act for the system, not
	for a person whose access is being checked."""
	from setu.github import bot

	return bool(
		frappe.session.user == "Administrator"
		or frappe.flags.in_install
		or frappe.flags.in_migrate
		or frappe.flags.in_patch
		or bot.inbound()
	)


def refuse_unopenable_reference(doctype: str | None, name: str | None) -> None:
	"""Refuse a reference to ``doctype``/``name`` when it belongs to an
	Envision project the session user cannot open. Names no project."""
	project = share_project(doctype, name)
	if project and not can_access_project(project):
		frappe.throw(_(REFERENCE_REFUSED), frappe.PermissionError)


def guard_todo_reference(doc, method=None) -> None:
	"""ToDo ``validate``: a ToDo may point only at a record the user can open.

	Anyone may create a ToDo (role All), and opening it in Desk shows the
	referenced record's title. Checked when the reference is set or changed,
	whatever ``ignore_permissions`` says: Frappe's own "Assign To" inserts its
	ToDo that way, as the assigning user.
	"""
	if acting_as_system():
		return
	if not (
		doc.is_new() or doc.has_value_changed("reference_type") or doc.has_value_changed("reference_name")
	):
		return
	refuse_unopenable_reference(doc.reference_type, doc.reference_name)


def guard_timesheet_references(doc, method=None) -> None:
	"""Timesheet ``validate``: a time log may name only a project or task the
	user can open (its row fetches the project's title on save). Rows that
	were already saved are left alone."""
	if acting_as_system():
		return
	before = doc.get_doc_before_save()
	saved = {(row.project, row.task) for row in (before.get("time_logs") if before else None) or []}
	for row in doc.get("time_logs") or []:
		if (row.project, row.task) in saved:
			continue
		refuse_unopenable_reference("Project", row.project)
		refuse_unopenable_reference("Task", row.task)


def guard_task_dependencies(doc, method=None) -> None:
	"""Task ``validate``: a task may depend only on tasks the user can open.
	A dependency row copies the other task's subject on save, and Task names
	are sequential, so otherwise any member could read another project's
	tasks one by one. Rows that were already saved are left alone."""
	if acting_as_system() or doc.flags.ignore_permissions:
		return
	before = doc.get_doc_before_save()
	saved = {row.task for row in (before.get("depends_on") if before else None) or []}
	for row in doc.get("depends_on") or []:
		if row.task and row.task not in saved:
			refuse_unopenable_reference("Task", row.task)


# Lists of records attached to others -----------------------------------------

# Doctype -> the records of it that sit in Envision projects ``{blocked}``
# names, as SQL. Projects themselves are matched by name.
ATTACHED_RECORDS = {
	"Project": None,
	"Task": "select `name` from `tabTask` where `project` in ({blocked})",
	"Envision Module": "select `name` from `tabEnvision Module` where `project` in ({blocked})",
	"Envision Link": "select `name` from `tabEnvision Link` where `project` in ({blocked})",
}


def attached_records_condition(table: str, doctype_column: str, name_column: str, user: str | None) -> str:
	"""A list condition hiding rows attached to records in Envision projects
	``user`` cannot open: their tags (Tag Link) and attachments (File).

	Frappe scopes these lists only by whether the user may read the attached
	DocType, so without this any Envision user could list every project's task
	titles by tag, and its attachments' names and links.
	"""
	user = user or frappe.session.user
	if user == "Administrator" or is_envision_admin(user):
		return ""
	projects = member_projects(user) if has_envision_access(user) else frozenset()
	blocked = "select `name` from `tabProject` where `envision_enabled`=1"
	if projects:
		names = ", ".join(frappe.db.escape(project) for project in sorted(projects))
		blocked += f" and `name` not in ({names})"
	kind = f"`{table}`.`{doctype_column}`"
	name = f"`{table}`.`{name_column}`"
	doctypes = ", ".join(frappe.db.escape(doctype) for doctype in ATTACHED_RECORDS)
	allowed = [f"coalesce({kind}, '') not in ({doctypes})"]
	for doctype, records in ATTACHED_RECORDS.items():
		inside = blocked if records is None else records.format(blocked=blocked)
		allowed.append(f"({kind}={frappe.db.escape(doctype)} and {name} not in ({inside}))")
	return "(" + " or ".join(allowed) + ")"


def get_tag_link_permission_query_conditions(user: str | None = None, doctype: str | None = None) -> str:
	return attached_records_condition("tabTag Link", "document_type", "document_name", user)


def get_file_permission_query_conditions(user: str | None = None, doctype: str | None = None) -> str:
	return attached_records_condition("tabFile", "attached_to_doctype", "attached_to_name", user)


# Rows with dynamic links don't automatically inherit the message's list
# permissions. In particular the owner of a File or Notification Log can have
# left the project. Keep Frappe's own checks too (for_user, etc.).
BOARD_REFERENCES = {
	"Comment": ("reference_doctype", "reference_name"),
	"Document Follow": ("ref_doctype", "ref_docname"),
	"File": ("attached_to_doctype", "attached_to_name"),
	"Notification Log": ("document_type", "document_name"),
	"Tag Link": ("document_type", "document_name"),
}


def is_board_reference(doctype: str, name: str) -> bool:
	if doctype not in BOARD_REFERENCES:
		return False
	return frappe.db.get_value(doctype, name, BOARD_REFERENCES[doctype][0]) == "Board Message"


def get_board_reference_conditions(user, doctype: str) -> str:
	from setu.envision.doctype.board_message.board_message import get_permission_query_conditions

	kind, name = BOARD_REFERENCES[doctype]
	scope = get_permission_query_conditions(user)
	# Only static column/table names from BOARD_REFERENCES; scope is the
	# same permission-checked Project subquery as the Board Message list.
	return (
		f"(coalesce(`tab{doctype}`.`{kind}`, '') != 'Board Message' or "
		f"`tab{doctype}`.`{name}` in (select `name` from `tabBoard Message` where {scope}))"
	)


def has_board_reference_permission(doc, ptype="read", user=None) -> bool:
	kind, name = BOARD_REFERENCES[doc.doctype]
	if doc.get(kind) != "Board Message":
		return True
	return bool(
		doc.get(name) and frappe.has_permission("Board Message", "read", doc=doc.get(name), user=user)
	)


class EnvisionFile:
	"""Private URL downloads call File.is_downloadable directly, outside
	the has_permission hooks, and Frappe otherwise always allows the uploader."""

	def is_downloadable(self):
		# Frappe mixes this into File at runtime via extend_doctype_class.
		return has_board_reference_permission(self) and super().is_downloadable()  # ty: ignore[missing-attribute]


def guard_board_edit(name: str) -> None:
	from setu.envision.doctype.board_message.board_message import require_editor

	message = frappe.get_doc("Board Message", name, for_update=True)
	message.check_permission("write")
	require_editor(message)


def guard_board_file(doc, method=None) -> None:
	before = doc.get_doc_before_save()
	if (
		before
		and before.attached_to_doctype == "Board Message"
		and (doc.has_value_changed("attached_to_name") or doc.has_value_changed("attached_to_doctype"))
	):
		frappe.throw(_("A board attachment cannot be moved."))
	if doc.attached_to_doctype != "Board Message":
		return
	if method != "on_trash" and not doc.is_private:
		frappe.throw(_("Board attachments must be private."))
	# Desk's remove_file also sets ignore_permissions for anyone with
	# write (including members who can pin). Only exempt parent teardown,
	# the unused-image sweep and server-side inline image insertion.
	if doc.flags.ignore_permissions:
		if method == "on_trash":
			if not frappe.db.exists("Board Message", doc.attached_to_name):
				return
			if doc.get("envision_unused_since") and frappe.session.user == "Administrator":
				return
		elif doc.is_new():
			from setu.api.media import INLINE_IMAGE_MARK

			if doc.attached_to_field == INLINE_IMAGE_MARK:
				return
	guard_board_edit(doc.attached_to_name)


def guard_board_tag(doc, method=None) -> None:
	if doc.document_type == "Board Message":
		guard_board_edit(doc.document_name)
