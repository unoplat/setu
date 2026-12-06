"""Customer-site whitelisted endpoints for Envision's Submit Feedback widget.

Every endpoint requires a signed-in user with Envision access (``@envision_endpoint("user")``).
Site enrollment and disconnection require write permission on ``Envision Feedback Settings``
(``Envision Administrator`` and ``System Manager`` by default; delegatable via Frappe's
Role Permission Manager). Submitting feedback is available to any signed-in Envision user
once the site is enrolled.
"""

from __future__ import annotations

import frappe
from frappe.rate_limiter import rate_limit

from setu.access import envision_endpoint
from setu.feedback import settings
from setu.feedback.client import FeedbackClientError


def _throw_client_error(exc: FeedbackClientError) -> None:
	if exc.rate_limited:
		frappe.throw(str(exc), frappe.TooManyRequestsError)
	if exc.conflict:
		frappe.throw(str(exc), frappe.ValidationError)
	frappe.throw(str(exc), frappe.ValidationError)


@frappe.whitelist(methods=["GET"])
@envision_endpoint("user")
def get_feedback_status() -> dict:
	return settings.get_status()


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def start_enrollment(admin_email: str) -> dict:
	try:
		return settings.start_enrollment(admin_email)
	except FeedbackClientError as exc:
		_throw_client_error(exc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def complete_enrollment(code: str) -> dict:
	try:
		return settings.complete_enrollment(code)
	except FeedbackClientError as exc:
		_throw_client_error(exc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def disconnect() -> dict:
	try:
		return settings.disconnect()
	except FeedbackClientError as exc:
		_throw_client_error(exc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
@rate_limit(limit=10, seconds=3600, ip_based=False, user_based=True)
def submit(message: str, feedback_type: str, submission_id: str) -> dict[str, str]:
	try:
		return settings.submit_feedback(
			message=message,
			feedback_type=feedback_type,
			submission_id=submission_id,
		)
	except FeedbackClientError as exc:
		_throw_client_error(exc)
