import frappe
from frappe import _
from frappe.model.document import Document

from setu.access import (
	MEMBERSHIP_EVENT,
	PROJECT_MEMBER,
	clear_member_projects_cache,
	has_envision_access,
	is_envision_admin,
)

# Layer 2: one user's membership of one Envision project (setu.access). Added
# and removed by Envision Administrators, from Envision (setu.api.member) or
# Desk. "Added by" and "added on" are the standard owner and creation.
# Administrators open every project, so they are never members.


class EnvisionProjectMember(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		project: DF.Link
		user: DF.Link
	# end: auto-generated types

	def validate(self):
		if not self.is_new() and (self.has_value_changed("project") or self.has_value_changed("user")):
			# A different project or user is a different membership: remove
			# this one and add the new one, so shares and caches follow.
			frappe.throw(_("A membership's project and user cannot change."), frappe.ValidationError)
		if not self.project or not frappe.db.exists("Project", self.project):
			frappe.throw(_("Project {0} not found").format(self.project), frappe.LinkValidationError)
		if not frappe.db.get_value("Project", self.project, "envision_enabled"):
			frappe.throw(_("Only Envision projects have members."), frappe.ValidationError)
		validate_member_candidate(self.user)
		if self.is_new() and frappe.db.exists(PROJECT_MEMBER, {"project": self.project, "user": self.user}):
			frappe.throw(
				_("{0} is already a member of this project.").format(self.user), frappe.DuplicateEntryError
			)

	def after_insert(self):
		membership_changed(self.project, self.user, "added")

	def on_trash(self):
		from setu.project_access import delete_shares, project_shares

		# A share would keep the project open to someone no longer a member.
		delete_shares([row.name for row in project_shares([self.project], user=self.user)])
		unassign_from_project(self.project, self.user)
		membership_changed(self.project, self.user, "removed")


def unassign_from_project(project: str, user: str) -> None:
	"""Someone leaving a project leaves its work: they are unassigned from its
	Tasks and Milestones and stop leading the Project or its Modules. Their
	comments and the records themselves stay.

	Each open assignment (ToDo) is cancelled as Desk's "Remove" does, so the
	Task's assignee list updates and its timeline records it, but without
	Frappe's per-task notification to a person who can no longer open the
	project.
	"""
	if frappe.db.get_value("Project", project, "envision_lead", for_update=True) == user:
		doc = frappe.get_doc("Project", project)
		doc.set("envision_lead", None)
		doc.save(ignore_permissions=True)

	ToDo = frappe.qb.DocType("ToDo")
	Task = frappe.qb.DocType("Task")
	todos = (
		frappe.qb.from_(ToDo)
		.inner_join(Task)
		.on(Task.name == ToDo.reference_name)
		.select(ToDo.name)
		.where(
			(ToDo.reference_type == "Task")
			& (ToDo.allocated_to == user)
			& (ToDo.status == "Open")
			& (Task.project == project)
		)
		.run(pluck=True)
	)
	for name in todos:
		todo = frappe.get_doc("ToDo", name)
		todo.status = "Cancelled"
		todo.save(ignore_permissions=True)

	for name in frappe.get_all("Envision Module", filters={"project": project, "lead": user}, pluck="name"):
		module = frappe.get_doc("Envision Module", name)
		module.lead = None
		module.save(ignore_permissions=True)


def validate_member_candidate(user: str | None) -> None:
	"""Members are enabled System Users with Envision access who are not
	admins: an admin opens every project already."""
	if not user or user in ("Administrator", "Guest"):
		frappe.throw(_("Choose a user to add to the project."), frappe.ValidationError)
	if not has_envision_access(user):
		frappe.throw(
			_("{0} must be an enabled Envision user to join a project.").format(user), frappe.ValidationError
		)
	if is_envision_admin(user):
		frappe.throw(
			_("{0} is an Envision Administrator and can already open every project.").format(user),
			frappe.ValidationError,
		)


def membership_changed(project: str, user: str, action: str) -> None:
	"""Forget this request's copy of the user's projects, so the rest of the
	request sees the change, and tell their open tabs after commit."""
	clear_member_projects_cache(user)
	frappe.publish_realtime(
		MEMBERSHIP_EVENT, {"project": project, "action": action}, user=user, after_commit=True
	)


def on_doctype_update():
	frappe.db.add_unique(PROJECT_MEMBER, ["project", "user"], constraint_name="unique_project_user")


def has_permission(doc, ptype="read", user=None) -> bool:
	"""Only Envision Administrators manage memberships, whatever the role."""
	return is_envision_admin(user or frappe.session.user)


def get_permission_query_conditions(user=None, doctype=None) -> str:
	return "" if is_envision_admin(user or frappe.session.user) else "1=0"
