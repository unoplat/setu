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
		membership_changed(self.project, self.user, "removed")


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
	"""Forget the user's cached projects and tell their open tabs, after commit.

	Cleared now, so this request sees the change, and again once the
	transaction ends either way, so a value cached meanwhile never outlives it.
	"""
	clear_member_projects_cache(user)
	frappe.db.after_commit.add(lambda: clear_member_projects_cache(user))
	frappe.db.after_rollback.add(lambda: clear_member_projects_cache(user))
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
