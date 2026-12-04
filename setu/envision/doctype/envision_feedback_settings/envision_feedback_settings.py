import frappe
from frappe import _
from frappe.model.document import Document


class EnvisionFeedbackSettings(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		connected_by: DF.Link | None
		connected_on: DF.Datetime | None
		pending_email: DF.Data | None
		site_binding: DF.Data | None
		site_id: DF.Data | None
		site_token: DF.Password | None
		status: DF.Literal["Disconnected", "Pending", "Connected"]
		verified_email: DF.Data | None
	# end: auto-generated types

	def validate(self) -> None:
		# DocType `write` permission acts as the Role Permission Manager delegation
		# knob for enrollment, while direct Desk/REST writes are blocked so fields
		# like `site_token` and `site_binding` can only be mutated by server methods.
		if (
			self.flags.get("from_feedback_api")
			or frappe.flags.in_install
			or frappe.flags.in_migrate
			or frappe.flags.in_patch
		):
			return
		frappe.throw(
			_("Manage Envision Feedback Settings from Envision Settings → Feedback."),
			frappe.PermissionError,
		)
