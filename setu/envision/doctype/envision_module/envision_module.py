import frappe
from frappe import _
from frappe.model.db_query import DatabaseQuery
from frappe.model.document import Document

from setu.access import has_envision_access, is_envision_admin, validate_member_users

# A Module is a lasting part of a project's product (Payments, Onboarding),
# with an optional lead and a description, and no status or dates. ERPNext has
# no record for this, so Envision owns it (docs/adr/0002). "Envision Module",
# not "Module", so it never reads as Frappe's own Module Def.


class EnvisionModule(Document):
	def validate(self):
		self.module_name = (self.module_name or "").strip()
		if not self.module_name:
			frappe.throw(_("Module name is required"), frappe.MandatoryError)
		self.validate_unique_name()
		# D8: a module lead is an Envision member, whether set from Envision,
		# Desk or the REST API. Only checked when it changes, so a lead who
		# later loses access does not block unrelated edits.
		if self.lead and (self.is_new() or self.has_value_changed("lead")):
			validate_member_users([self.lead], label=_("Module lead"), project=self.project)

	def validate_unique_name(self):
		"""Journey guardrail "Missing or duplicate name": one name per project,
		whatever the case, so the table never lists two "Payments". Runs on
		every save, so moving a module to another project checks that one."""
		others = frappe.get_all(
			"Envision Module",
			filters={"project": self.project, "name": ("!=", self.name or "")},
			pluck="module_name",
		)
		if self.module_name.casefold() in {other.casefold() for other in others}:
			project_name = frappe.db.get_value("Project", self.project, "project_name") or self.project
			frappe.throw(
				_("A module named {0} already exists in {1}.").format(
					frappe.bold(self.module_name), frappe.bold(project_name)
				),
				frappe.DuplicateEntryError,
			)


def has_permission(doc, ptype="read", user=None) -> bool:
	"""Restrict role and share permissions by Envision access and Project access.
	True lets Frappe continue checking role and user permissions; any falsey
	return, including None, denies."""
	user = user or frappe.session.user
	if not has_envision_access(user):
		return False
	# Members work in a project's modules; only admins delete them (Layer 2).
	if ptype == "delete":
		return is_envision_admin(user)
	if not doc.project:
		return ptype == "create"
	return bool(frappe.has_permission("Project", "read", doc=doc.project, user=user))


def get_permission_query_conditions(user=None):
	"""Desk, REST lists and reports must obey the same Project scope as reads.

	Let Frappe build the Project subquery, including user permissions, sharing
	and ERPNext's own query hook, rather than duplicating its access model.
	"""
	user = user or frappe.session.user
	if not has_envision_access(user) or not frappe.has_permission("Project", "read", user=user):
		return "1=0"
	query = DatabaseQuery("Project", user=user).execute(
		fields=["name"], order_by="", limit_page_length=0, run=False
	)
	return f"`tabEnvision Module`.`project` in ({query})"
