"""Per-site feedback enrollment state, token storage, and submission orchestration."""

from __future__ import annotations

import hashlib
import re
from typing import Any

import frappe
from frappe import _
from frappe.utils import get_url, now_datetime, validate_email_address
from frappe.utils.password import remove_encrypted_password

import setu
from setu.api import media
from setu.feedback import client, content
from setu.feedback.client import FeedbackClientError

SETTINGS_DOCTYPE = "Envision Feedback Settings"
_CODE_RE = re.compile(r"^\d{6}$")


def enrollment_lock(timeout: int = 60, blocking_timeout: int = 10):
	"""Serialize enrollment and disconnect mutations on this site."""
	return frappe.cache.lock(
		frappe.cache.make_key("envision:feedback:enrollment"),
		timeout=timeout,
		blocking_timeout=blocking_timeout,
	)


def can_manage_feedback() -> bool:
	"""Admins with write permission on Envision Feedback Settings (System Manager by default)."""
	if frappe.session.user == "Guest":
		return False
	if frappe.session.user == "Administrator":
		return True
	return bool(frappe.has_permission(SETTINGS_DOCTYPE, "write"))


def require_manager() -> None:
	if not can_manage_feedback():
		frappe.throw(
			_("Only an administrator with Feedback Settings access can manage this connection."),
			frappe.PermissionError,
		)


def site_binding() -> str:
	"""Fingerprint of this site and database; detects cloned or restored copies."""
	return hashlib.sha256(f"{frappe.local.site}:{frappe.conf.db_name}".encode()).hexdigest()


def settings_doc():
	return frappe.get_single(SETTINGS_DOCTYPE)


def _save_settings(doc) -> None:
	doc.flags.from_feedback_api = True
	doc.save(ignore_permissions=True)


def read_site_token(doc) -> tuple[str | None, bool]:
	"""Return `(token, decrypt_failed)` without raising on encryption_key mismatch."""
	if not doc.site_token:
		return None, False
	try:
		token = doc.get_password("site_token", raise_exception=False)
	except Exception:
		return None, True
	if not token:
		return None, True
	return token, False


def is_binding_mismatch(doc) -> bool:
	if doc.status != "Connected":
		return False
	if not doc.site_id:
		return True
	if doc.site_binding and doc.site_binding != site_binding():
		return True
	token, decrypt_failed = read_site_token(doc)
	return decrypt_failed or not token


def current_site_url() -> str:
	host_name = (frappe.conf.get("host_name") or "").strip().rstrip("/")
	if host_name:
		return host_name
	return (get_url() or "").strip().rstrip("/")


def current_setu_version() -> str:
	return getattr(setu, "__version__", "") or ""


def get_status() -> dict[str, Any]:
	doc = settings_doc()
	manage = can_manage_feedback()
	mismatch = is_binding_mismatch(doc)
	connected = doc.status == "Connected" and not mismatch
	status_value = doc.status or "Disconnected"

	result: dict[str, Any] = {
		"connected": connected,
		"status": status_value,
		"can_manage": manage,
		"site_binding_mismatch": mismatch,
	}
	if manage:
		result.update(
			{
				"verified_email": doc.verified_email or None,
				"pending_email": doc.pending_email or None,
				"connected_by": doc.connected_by or None,
				"connected_on": str(doc.connected_on) if doc.connected_on else None,
				"intake_url": client.intake_base_url(),
			}
		)
	return result


def start_enrollment(admin_email: str) -> dict[str, Any]:
	require_manager()
	clean_email = (admin_email or "").strip().lower()
	if not clean_email or not validate_email_address(clean_email):
		frappe.throw(_("Enter a valid email address."), frappe.ValidationError)

	with enrollment_lock():
		response = client.post_start_enrollment(
			site_url=current_site_url(),
			admin_email=clean_email,
			setu_version=current_setu_version(),
		)
		doc = settings_doc()
		# Best-effort revoke any previous active token before moving to a fresh Pending site_id.
		if doc.status == "Connected" and doc.site_id and not is_binding_mismatch(doc):
			old_token, old_decrypt_failed = read_site_token(doc)
			if old_token and not old_decrypt_failed:
				try:
					client.post_disconnect_site(site_id=doc.site_id, site_token=old_token)
				except FeedbackClientError:
					pass
		remove_encrypted_password(
			SETTINGS_DOCTYPE, SETTINGS_DOCTYPE, fieldname="site_token", raise_exception=False
		)
		doc.site_token = None
		doc.verified_email = None
		doc.site_binding = None
		doc.connected_by = None
		doc.connected_on = None
		doc.status = "Pending"
		doc.site_id = response["site_id"]
		doc.pending_email = clean_email
		_save_settings(doc)
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		return get_status()


def complete_enrollment(code: str) -> dict[str, Any]:
	require_manager()
	clean_code = re.sub(r"\s+", "", code or "")
	if not _CODE_RE.fullmatch(clean_code):
		frappe.throw(_("Enter the 6-digit verification code from your email."), frappe.ValidationError)

	with enrollment_lock():
		doc = settings_doc()
		if doc.status != "Pending" or not doc.site_id:
			frappe.throw(
				_("Start enrollment first to receive a verification code."),
				frappe.ValidationError,
			)

		response = client.post_complete_enrollment(site_id=doc.site_id, code=clean_code)
		doc.status = "Connected"
		doc.site_id = response["site_id"]
		doc.site_token = response["site_token"]
		doc.verified_email = response["verified_email"]
		doc.pending_email = None
		doc.site_binding = site_binding()
		doc.connected_by = frappe.session.user
		doc.connected_on = now_datetime()
		_save_settings(doc)
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		return get_status()


def disconnect() -> dict[str, Any]:
	require_manager()

	with enrollment_lock():
		doc = settings_doc()
		if doc.status == "Connected" and doc.site_id and not is_binding_mismatch(doc):
			token, decrypt_failed = read_site_token(doc)
			if token and not decrypt_failed:
				try:
					client.post_disconnect_site(site_id=doc.site_id, site_token=token)
				except FeedbackClientError:
					# Local disconnect must succeed even if Unoplat is unreachable or token was revoked.
					pass

		remove_encrypted_password(
			SETTINGS_DOCTYPE, SETTINGS_DOCTYPE, fieldname="site_token", raise_exception=False
		)
		doc.status = "Disconnected"
		doc.site_id = None
		doc.site_token = None
		doc.pending_email = None
		doc.verified_email = None
		doc.site_binding = None
		doc.connected_by = None
		doc.connected_on = None
		_save_settings(doc)
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		return get_status()


def submit_feedback(*, message: str, feedback_type: str, submission_id: str) -> dict[str, str]:
	"""Validate feedback, store public inline images, and forward to Unoplat's Helpdesk intake."""
	clean_submission_id = content.validate_submission_id(submission_id)
	clean_type = content.validate_feedback_type(feedback_type)
	if not isinstance(message, str):
		frappe.throw(_("Write your feedback before sending."), frappe.ValidationError)

	doc = settings_doc()
	if doc.status != "Connected":
		frappe.throw(
			_("Feedback isn't connected yet. Ask your administrator to connect it in Settings → Feedback."),
			frappe.ValidationError,
		)
	if is_binding_mismatch(doc):
		frappe.throw(
			_(
				"This site looks like a copied or restored environment. "
				"Ask your administrator to reconnect feedback in Settings → Feedback."
			),
			frappe.ValidationError,
		)

	token, decrypt_failed = read_site_token(doc)
	if decrypt_failed or not token or not doc.site_id:
		frappe.throw(
			_("Feedback credentials need to be reconnected by your administrator in Settings → Feedback."),
			frappe.ValidationError,
		)

	message_with_images = media.store_feedback_images(message, SETTINGS_DOCTYPE, SETTINGS_DOCTYPE)
	validated = content.validate_submission_content(message_with_images, clean_type)

	user_email = frappe.session.user
	user_full_name = frappe.db.get_value("User", user_email, "full_name") or user_email

	return client.post_create_ticket(
		site_id=doc.site_id,
		site_token=token,
		message_html=validated["message_html"],
		feedback_type=validated["feedback_type"],
		submission_id=clean_submission_id,
		setu_version=current_setu_version(),
		reporter_name=str(user_full_name),
		reporter_email=str(user_email),
	)
