"""Customer-site whitelisted endpoints for Envision's Submit Feedback widget.

Every endpoint requires a signed-in user with Envision access (`has_app_permission()`).
Site enrollment and disconnection require write permission on `Envision Feedback Settings`
(`System Manager` by default; delegatable via Frappe's Role Permission Manager).
Submitting feedback is available to any signed-in Envision user once the site is enrolled.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.rate_limiter import rate_limit

from setu.api.permission import has_app_permission
from setu.feedback import settings
from setu.feedback.client import FeedbackClientError


def _require_app_access() -> None:
	if not has_app_permission():
		frappe.throw(_("You do not have permission to access Envision."), frappe.PermissionError)


def _throw_client_error(exc: FeedbackClientError) -> None:
	if exc.rate_limited:
		frappe.throw(str(exc), frappe.TooManyRequestsError)
	if exc.conflict:
		frappe.throw(str(exc), frappe.ValidationError)
	frappe.throw(str(exc), frappe.ValidationError)


@frappe.whitelist(methods=["GET"])
def get_feedback_status() -> dict:
	_require_app_access()
	return settings.get_status()


@frappe.whitelist(methods=["POST"])
def start_enrollment(admin_email: str) -> dict:
	_require_app_access()
	try:
		return settings.start_enrollment(admin_email)
	except FeedbackClientError as exc:
		_throw_client_error(exc)


@frappe.whitelist(methods=["POST"])
def complete_enrollment(code: str) -> dict:
	_require_app_access()
	try:
		return settings.complete_enrollment(code)
	except FeedbackClientError as exc:
		_throw_client_error(exc)


@frappe.whitelist(methods=["POST"])
def disconnect() -> dict:
	_require_app_access()
	try:
		return settings.disconnect()
	except FeedbackClientError as exc:
		_throw_client_error(exc)


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=10, seconds=3600, ip_based=False, user_based=True)
def submit(message: str, feedback_type: str, submission_id: str) -> dict[str, str]:
	_require_app_access()
	try:
		return settings.submit_feedback(
			message=message,
			feedback_type=feedback_type,
			submission_id=submission_id,
		)
	except FeedbackClientError as exc:
		_throw_client_error(exc)
