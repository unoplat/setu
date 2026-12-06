import frappe
from frappe import _
from frappe.model.document import Document

from setu.access import has_envision_access

# A personal todo list (My todos): one person's private grouping of personal
# todos, Basecamp-style. Ownership is the standard ``owner`` column, and privacy
# is enforced on the DocType (has_permission and get_permission_query_conditions
# in hooks.py), just like Envision Todo and Envision View.


class EnvisionTodoList(Document):
	def validate(self):
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("List title is required"), frappe.MandatoryError)
		self.notes = (self.notes or "").strip()


def on_doctype_update():
	frappe.db.add_index("Envision Todo List", ["owner", "creation"])


def has_permission(doc, ptype="read", user=None) -> bool:
	"""Restrict, never grant: a personal todo list is its creator's alone,
	whatever the role. True lets Frappe continue checking role and user
	permissions; any falsey return, including None, denies."""
	user = user or frappe.session.user
	if not has_envision_access(user):
		return False
	if ptype == "create" or doc.is_new():
		return True
	return doc.owner == user


def get_permission_query_conditions(user=None):
	"""Desk lists, the REST API and reports show only one's own todo lists."""
	user = user or frappe.session.user
	if not has_envision_access(user):
		return "1=0"
	return f"`tabEnvision Todo List`.`owner` = {frappe.db.escape(user)}"
