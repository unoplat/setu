import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint, getdate, now_datetime

from setu.access import has_envision_access

# A personal todo (My todos): one person's private item, independent of any
# Project or Task. Ownership is the standard ``owner`` column, and privacy is
# enforced on the DocType (has_permission and get_permission_query_conditions
# in hooks.py), just like Envision View.


class EnvisionTodo(Document):
	def validate(self):
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("Todo title is required"), frappe.MandatoryError)

		self.todo_list = self.todo_list or None
		if self.todo_list:
			list_owner = frappe.db.get_value("Envision Todo List", self.todo_list, "owner")
			if not list_owner:
				frappe.throw(
					_("Todo list {0} does not exist.").format(frappe.bold(self.todo_list)),
					frappe.LinkValidationError,
				)
			expected_owner = self.owner or frappe.session.user
			if list_owner != expected_owner:
				frappe.throw(
					_("You can only add todos to your own lists."),
					frappe.PermissionError,
				)

		self.start_date = self.start_date or None
		self.end_date = self.end_date or None
		if self.start_date and not self.end_date:
			frappe.throw(
				_("An end date is required when a start date is set."),
				frappe.exceptions.InvalidDates,
			)
		if self.start_date and self.end_date and getdate(self.start_date) > getdate(self.end_date):
			frappe.throw(
				_("Start date cannot be after the end date."),
				frappe.exceptions.InvalidDates,
			)

		self.is_done = 1 if cint(self.is_done) else 0
		if self.is_done:
			if self.is_new() or self.has_value_changed("is_done") or not self.completed_on:
				self.completed_on = now_datetime()
		else:
			self.completed_on = None


def on_doctype_update():
	frappe.db.add_index("Envision Todo", ["owner", "is_done", "end_date"])
	frappe.db.add_index("Envision Todo", ["owner", "todo_list", "is_done"])


def has_permission(doc, ptype="read", user=None) -> bool:
	"""Restrict, never grant: a personal todo is its creator's alone, whatever
	the role. True lets Frappe continue checking role and user permissions; any
	falsey return, including None, denies."""
	user = user or frappe.session.user
	if not has_envision_access(user):
		return False
	if ptype == "create" or doc.is_new():
		return True
	return doc.owner == user


def get_permission_query_conditions(user=None):
	"""Desk lists, the REST API and reports show only one's own todos."""
	user = user or frappe.session.user
	if not has_envision_access(user):
		return "1=0"
	return f"`tabEnvision Todo`.`owner` = {frappe.db.escape(user)}"
