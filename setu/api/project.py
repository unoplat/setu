import frappe
from frappe import _

from setu.access import envision_endpoint, is_envision_admin, project_users
from setu.api.board_message import delete_project_messages
from setu.api.link import delete_project_links
from setu.api.member import delete_project_members
from setu.api.milestone import envision_projects
from setu.api.module import delete_project_modules
from setu.api.task import LIVE_TASKS
from setu.api.timeline import people_details
from setu.api.view import delete_project_views
from setu.github.projects import delete_project_route
from setu.project_access import is_envision_project

# Envision's Project endpoints. Projects are standard ERPNext Projects (ADR
# 0001); Envision adds a management flag and optional lead, keeps the description in
# ERPNext's own ``notes``, and puts its two rules for deleting a project in the
# Project's ``on_trash`` (see ``guard_project_delete``) so they also hold for
# Desk and the REST API. Who may open an Envision project is Layer 2's
# (setu.project_access); only Envision Administrators create and delete them.

# Who may delete a project outside Envision, besides its creator.
DELETE_ROLE = "Projects Manager"


class ProjectHasTasksError(frappe.ValidationError):
	"""Deleting is refused while the project still has tasks or subtasks."""


@frappe.whitelist(methods=["POST"])
@envision_endpoint("admin")
def create_project(project_name: str, description: str | None = None) -> dict:
	"""Create an Envision-managed ERPNext Project from the Create Project dialog.

	- Company is resolved server-side so the dialog never asks for it.
	- The description arrives as HTML from Envision's rich text editor and is
	  stored in ERPNext's ``notes``, so Desk users see the same text and Envision
	  reopens it unchanged. Frappe sanitizes it on save like any Text Editor value.
	- Only Envision Administrators create Envision projects; they then add
	  members (setu.api.member).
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
def count_blocked_tasks() -> int:
	"""Blocked Tasks across every Envision-enabled Project the user can read,
	for the Home greeting ("5 tasks are blocked"), in one query.

	Counts the Tasks the Board lists (``LIVE_TASKS``), Subtasks included, and
	only those the user can read.
	"""
	projects = envision_projects()
	if not projects:
		return 0
	rows = frappe.get_list(
		"Task",
		filters={**LIVE_TASKS, "project": ["in", list(projects)], "status": "Blocked"},
		fields=[{"COUNT": "*", "as": "tasks"}],
		limit_page_length=0,
	)
	return int(rows[0].tasks) if rows else 0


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
def update_project(
	name: str, project_name: str, description: str | None = None, lead: str | None = None
) -> dict:
	"""Save General settings. Omit lead to keep it, or send "" to clear it.
	Return the saved values since Frappe may clean the description HTML."""
	doc = frappe.get_doc("Project", name)
	doc.check_permission("write")
	doc.project_name = require_project_name(project_name)
	doc.notes = (description or "").strip()
	if lead is not None:
		doc.set("envision_lead", lead.strip() or None)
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
	"""``on_trash`` hook for Project (hooks.py): an Envision project is deleted
	only by an Envision Administrator, any other only by its creator or a
	Projects Manager, and only once it has no tasks and, with GitHub sync on,
	no Issue waiting to be deleted. Its modules, links, board messages,
	memberships and everyone's views of it go with it, and it leaves every My
	tasks view's project filter (a view filtering on it alone goes too;
	``delete_project_views``), and so do its GitHub repository route and Issue
	links. The refusals never name the project: the caller may not be able
	to read it."""
	if not user_may_delete(doc):
		if is_envision_project(doc):
			msg = _("Only an Envision Administrator can delete this project.")
		else:
			msg = _("Only the project creator or a Projects Manager can delete this project.")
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
	# Modules, links, board messages and memberships belong to their project,
	# and would otherwise block the delete as linked records.
	delete_project_modules(doc.name)
	delete_project_links(doc.name)
	delete_project_messages(doc.name)
	delete_project_views(doc.name)
	delete_project_members(doc.name)


def guard_envision_enabled_change(doc, method=None) -> None:
	"""``validate`` hook for Project (hooks.py): only an Envision
	Administrator turns ``envision_enabled`` on or off, or creates a project
	with it on. Turning it on would bring a project under Envision's rules;
	turning it off would let a Projects Manager delete it, bypassing
	``guard_project_delete`` and taking its Envision records with it."""
	if doc.is_new():
		if not doc.get("envision_enabled"):
			return
	elif not doc.has_value_changed("envision_enabled"):
		return
	if is_envision_admin(frappe.session.user):
		return
	frappe.throw(
		_("Only an Envision Administrator can turn Envision on or off for a project."),
		frappe.PermissionError,
	)


def validate_project_lead(doc, method=None) -> None:
	"""Validate changes from Envision, Desk and REST against the project being saved."""
	lead = doc.get("envision_lead")
	if not lead or not (doc.is_new() or doc.has_value_changed("envision_lead")):
		return
	if not doc.get("envision_enabled"):
		frappe.throw(_("Only Envision projects can have a project lead."))
	# Use the incoming project's scope even on insert or when enabling it:
	# the stored flag used by validate_member_users isn't set yet.
	for user in project_users(doc.name):
		if user.casefold() == lead.casefold():
			doc.set("envision_lead", user)
			return
	frappe.throw(_("Choose a project lead who can open this project."))


def project_settings(doc) -> dict:
	lead = doc.get("envision_lead")
	return {
		"name": doc.name,
		"project_name": doc.project_name,
		"description": doc.notes or "",
		"lead": people_details({lead}).get(lead) if lead else None,
		"task_count": task_count(doc.name),
		"can_delete": user_may_delete(doc) and frappe.has_permission("Project", "delete", doc),
	}


def user_may_delete(doc) -> bool:
	"""Envision projects: Envision Administrators only. Others: their creator
	or a Projects Manager, as before Envision."""
	user = frappe.session.user
	if user == "Guest":
		return False
	if user == "Administrator":
		return True
	if is_envision_project(doc):
		return is_envision_admin(user)
	return doc.owner == user or DELETE_ROLE in frappe.get_roles(user)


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
