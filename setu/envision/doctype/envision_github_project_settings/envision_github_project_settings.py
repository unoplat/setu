import frappe
from frappe.model.db_query import DatabaseQuery
from frappe.model.document import Document
from frappe.utils import now_datetime

from setu.access import has_envision_access
from setu.github import projects

# One Project's route to one GitHub repository (docs/adr/0007). Generic
# DocType access is read-only, for System Managers who can read the Project,
# and the hooks below deny every generic write. (Frappe gives a DocType with no
# permission rows full System Manager access, so the JSON grants read only
# rather than nothing.) Routes change through setu.github.projects; any write
# that reaches this controller, Administrator's included, passes the same
# checks there.


class EnvisionGitHubProjectSettings(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		activated_by: DF.Link | None
		activated_on: DF.Datetime | None
		activation_import_page: DF.Int
		activation_import_state: DF.Literal["", "Queued", "Running", "Done", "Failed"]
		connected_by: DF.Link | None
		connected_on: DF.Datetime | None
		deletion_acknowledged_by: DF.Link | None
		deletion_acknowledged_on: DF.Datetime | None
		last_error: DF.SmallText | None
		privacy_acknowledged_by: DF.Link | None
		privacy_acknowledged_on: DF.Datetime | None
		project: DF.Link
		publication_acknowledged: DF.Check
		recovery_cursor: DF.Data | None
		recovery_sweep_end: DF.Data | None
		repository: DF.Link
		sync_enabled: DF.Check
	# end: auto-generated types

	def before_insert(self):
		# Server-controlled attribution: whatever a caller sent is replaced.
		self.connected_by = frappe.session.user
		self.connected_on = now_datetime()

	def validate(self):
		projects.validate_route_document(self)

	def on_trash(self):
		projects.require_route_permission(self.project)


def _can_read_github_route(user: str) -> bool:
	return has_envision_access(user) or "System Manager" in frappe.get_roles(user)


def has_permission(doc, ptype="read", user=None) -> bool:
	"""Generic access is read-only and scoped to Envision members or System Managers
	who can read the Project. Any falsey return, including None, denies."""
	user = user or frappe.session.user
	if not _can_read_github_route(user) or ptype not in ("read", "report"):
		return False
	return bool(doc.project and frappe.has_permission("Project", "read", doc=doc.project, user=user))


def get_permission_query_conditions(user=None):
	"""Desk, REST lists and reports obey the same Project scope as reads
	(the same subquery approach as Board Message)."""
	user = user or frappe.session.user
	if not _can_read_github_route(user) or not frappe.has_permission("Project", "read", user=user):
		return "1=0"
	query = DatabaseQuery("Project", user=user).execute(
		fields=["name"], order_by="", limit_page_length=0, run=False
	)
	return f"`tabEnvision GitHub Project Settings`.`project` in ({query})"
