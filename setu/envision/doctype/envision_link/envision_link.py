from urllib.parse import urlsplit

import frappe
from frappe import _
from frappe.model.db_query import DatabaseQuery
from frappe.model.document import Document

from setu.access import has_envision_access, is_envision_admin

# A Link is a web address the team keeps with a project (its docs, dashboards,
# design files), shown as a door on the project's Links board. ERPNext has no
# record for this, so Envision owns it (docs/adr/0005). Only http and https
# addresses are kept, and Envision never fetches one: no favicon, no preview.

WEB_SCHEMES = ("http", "https")


class EnvisionLink(Document):
	def validate(self):
		self.link_name = (self.link_name or "").strip()
		if not self.link_name:
			frappe.throw(_("Link name is required"), frappe.MandatoryError)
		self.url = (self.url or "").strip()
		# Search indexes the host, never the whole address: a path or query
		# string can hold a token.
		self.host = web_host(self.url)
		self.description = (self.description or "").strip()


def web_host(url: str) -> str:
	"""The lowercase host of an http or https address, or an error."""
	if not url:
		frappe.throw(_("Web address is required"), frappe.MandatoryError)
	try:
		parts = urlsplit(url)
		# Reading the port refuses one that is not a number.
		parts.port
	except ValueError:
		parts = None
	host = (parts.hostname if parts else None) or ""
	if (
		not parts
		or parts.scheme.lower() not in WEB_SCHEMES
		or not host
		or any(char.isspace() for char in url)
	):
		frappe.throw(
			_("Enter a web address that starts with http:// or https://, such as https://example.com."),
			frappe.ValidationError,
		)
	return host


def has_permission(doc, ptype="read", user=None) -> bool:
	"""Restrict role and share permissions by Envision access and Project access.
	True lets Frappe continue checking role and user permissions; any falsey
	return, including None, denies."""
	user = user or frappe.session.user
	if not has_envision_access(user):
		return False
	# Members work in a project's links; only admins delete them (Layer 2).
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
	return f"`tabEnvision Link`.`project` in ({query})"
