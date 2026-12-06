import frappe
from frappe import _

from setu.access import envision_endpoint, is_envision_admin
from setu.api.board_message import delete_project_messages
from setu.api.link import delete_project_links
from setu.api.module import delete_project_modules
from setu.api.view import delete_project_views
from setu.github.projects import delete_project_route

# Envision's Project endpoints. Projects are standard ERPNext Projects (ADR
# 0001); Envision adds the ``envision_enabled`` flag, keeps the description in
# ERPNext's own ``notes``, and puts its two rules for deleting a project in the
# Project's ``on_trash`` (see ``guard_project_delete``) so they also hold for
# Desk and the REST API.

DELETE_ROLE = "Projects Manager"


class ProjectHasTasksError(frappe.ValidationError):
	"""Deleting is refused while the project still has tasks or subtasks."""


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def create_project(project_name: str, description: str | None = None) -> dict:
	"""Create an Envision-managed ERPNext Project from the Create Project dialog.

	- Company is resolved server-side so the dialog never asks for it.
	- The description arrives as HTML from Envision's rich text editor and is
	  stored in ERPNext's ``notes``, so Desk users see the same text and Envision
	  reopens it unchanged. Frappe sanitizes it on save like any Text Editor value.
	- Access follows ERPNext's standard Project role permissions.
	- POST only: the method writes, and Frappe commits after a successful POST.
	"""
	project_name = require_project_name(project_name)

	doc = frappe.new_doc("Project")
	doc.project_name = project_name
	doc.company = resolve_company()
	doc.envision_enabled = 1
	doc.notes = (description or "").strip()
	doc.insert()
	return {"name": doc.name, "project_name": doc.project_name}


@frappe.whitelist()
@envision_endpoint("user")
def get_project_settings(name: str) -> dict:
	"""What the Project Settings screen shows: the editable details plus the
	facts that decide whether the Danger zone is offered at all."""
	doc = frappe.get_doc("Project", name)
	doc.check_permission("read")
	return project_settings(doc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_project(name: str, project_name: str, description: str | None = None) -> dict:
	"""Save the General section of Project Settings. Returns the settings as
	saved, since Frappe's HTML cleaning may change the description slightly."""
	doc = frappe.get_doc("Project", name)
	doc.check_permission("write")
	doc.project_name = require_project_name(project_name)
	doc.notes = (description or "").strip()
	doc.save()
	return project_settings(doc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_project(name: str) -> dict:
	"""Delete a Project from its Danger zone. ``guard_project_delete`` runs from
	``on_trash`` and refuses when the user may not, or when tasks remain."""
	doc = frappe.get_doc("Project", name)
	doc.check_permission("delete")
	frappe.delete_doc("Project", name)
	return {"name": name, "project_name": doc.project_name}


def guard_project_delete(doc, method=None) -> None:
	"""``on_trash`` hook for Project (hooks.py): only the project's creator or a
	Projects Manager may delete it, and only once it has no tasks and, with GitHub
	sync on, no Issue waiting to be deleted. Its modules, links, board messages and
	everyone's views of it go with it, and it leaves every My tasks view's project
	filter (a view filtering on it alone goes too; ``delete_project_views``), and so
	do its GitHub repository route and Issue links."""
	if not user_may_delete(doc):
		if is_envision_project(doc):
			msg = _("Only the project creator or an Envision Administrator can delete {0}.").format(
				frappe.bold(doc.project_name)
			)
		else:
			msg = _("Only the project creator or a Projects Manager can delete {0}.").format(
				frappe.bold(doc.project_name)
			)
		frappe.throw(msg, frappe.PermissionError)
	if task_count(doc.name):
		frappe.throw(
			_("{0} still has tasks. Move or delete them, then try again.").format(
				frappe.bold(doc.project_name)
			),
			ProjectHasTasksError,
		)
	# Its GitHub repository route (docs/adr/0007) and Issue links would block it the
	# same way as the records below. First, because pending Issue deletes can refuse
	# the delete, and then nothing else has been touched.
	delete_project_route(doc.name)
	# Modules, links and board messages belong to their project, and would
	# otherwise block the delete as linked records.
	delete_project_modules(doc.name)
	delete_project_links(doc.name)
	delete_project_messages(doc.name)
	delete_project_views(doc.name)


def guard_envision_enabled_change(doc, method=None) -> None:
	"""``validate`` hook for Project (hooks.py): turning Envision off on an
	existing Project is limited to whoever may delete an Envision project (its
	creator or an Envision Administrator). Otherwise a Projects Manager could
	untick ``envision_enabled`` in Desk and then delete the project, bypassing
	``guard_project_delete`` and taking its Envision records with it."""
	if doc.is_new() or doc.get("envision_enabled") or not doc.has_value_changed("envision_enabled"):
		return
	user = frappe.session.user
	if user == "Administrator" or doc.owner == user or is_envision_admin(user):
		return
	frappe.throw(
		_("Only the project creator or an Envision Administrator can disable Envision on {0}.").format(
			frappe.bold(doc.project_name)
		),
		frappe.PermissionError,
	)


# Envision records that belong to a Project. Any of them makes the Project
# Envision-managed for deletion, even with ``envision_enabled`` off.
ENVISION_PROJECT_RECORDS = (
	"Envision Module",
	"Envision Link",
	"Board Message",
	"Envision View",
	"Envision GitHub Project Settings",
)


def is_envision_project(doc) -> bool:
	if doc.get("envision_enabled"):
		return True
	return any(frappe.db.exists(doctype, {"project": doc.name}) for doctype in ENVISION_PROJECT_RECORDS)


def project_settings(doc) -> dict:
	return {
		"name": doc.name,
		"project_name": doc.project_name,
		"description": doc.notes or "",
		"task_count": task_count(doc.name),
		"can_delete": user_may_delete(doc) and frappe.has_permission("Project", "delete", doc),
	}


def user_may_delete(doc) -> bool:
	user = frappe.session.user
	if user == "Guest":
		return False
	if user == "Administrator" or doc.owner == user:
		return True
	if is_envision_project(doc):
		return is_envision_admin(user)
	return DELETE_ROLE in frappe.get_roles(user)


def task_count(project: str) -> int:
	"""Tasks and subtasks alike carry the project, so one count covers both."""
	return frappe.db.count("Task", {"project": project})


def require_project_name(project_name: str | None) -> str:
	project_name = (project_name or "").strip()
	if not project_name:
		frappe.throw(_("Project name is required"), frappe.MandatoryError)
	return project_name


def resolve_company() -> str:
	company = frappe.defaults.get_user_default("Company") or frappe.defaults.get_global_default("company")
	if company:
		return company
	companies = frappe.get_all("Company", pluck="name", limit=2)
	if len(companies) == 1:
		return companies[0]
	frappe.throw(_("Set a default Company before creating projects."), title=_("No default Company"))
