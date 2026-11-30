"""Server-to-server HTTP client for Unoplat's central Helpdesk feedback intake."""

from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import urlsplit

import frappe
import requests
from frappe import _

DEFAULT_INTAKE_URL = "https://unoplat-technologies.m.frappe.cloud"
DEFAULT_INTAKE_MODULE = "unoplat_feedback_intake.api"

SITE_HEADER = "X-Setu-Site"
TOKEN_HEADER = "X-Setu-Token"
CONNECT_TIMEOUT_SECONDS = 5.0
READ_TIMEOUT_SECONDS = 15.0

_SITE_ID_RE = re.compile(r"^[0-9a-fA-F_-]{16,128}$")
_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{32,256}$")


class FeedbackClientError(Exception):
	"""User-safe error from an outbound call to Unoplat's central intake service."""

	def __init__(
		self,
		message: str,
		*,
		status: int | None = None,
		auth_expired: bool = False,
		rate_limited: bool = False,
		conflict: bool = False,
		retryable: bool = False,
	):
		super().__init__(message)
		self.status = status
		self.auth_expired = auth_expired
		self.rate_limited = rate_limited
		self.conflict = conflict
		self.retryable = retryable


def intake_base_url() -> str:
	"""Resolved base URL for Unoplat's central Helpdesk intake service."""
	raw = (frappe.conf.get("setu_feedback_intake_url") or DEFAULT_INTAKE_URL).strip().rstrip("/")
	parsed = urlsplit(raw)
	allow_http = bool(frappe.conf.get("setu_feedback_allow_http_intake"))
	allowed_schemes = ("https", "http") if allow_http else ("https",)
	if (
		parsed.scheme.lower() not in allowed_schemes
		or not parsed.hostname
		or parsed.username
		or parsed.password
		or parsed.query
		or parsed.fragment
	):
		raise FeedbackClientError(_("Feedback service URL is misconfigured on this site."))
	return raw


def intake_module() -> str:
	raw = (frappe.conf.get("setu_feedback_intake_module") or DEFAULT_INTAKE_MODULE).strip().strip(".")
	if not raw or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.]*", raw):
		raise FeedbackClientError(_("Feedback service module is misconfigured on this site."))
	return raw


def _method_url(method_name: str) -> str:
	return f"{intake_base_url()}/api/method/{intake_module()}.{method_name}"


def _extract_server_message(response: requests.Response) -> str | None:
	"""Best-effort extract of a safe user-facing message from a Frappe JSON error response."""
	try:
		body = response.json()
	except ValueError:
		return None
	if not isinstance(body, dict):
		return None

	raw_messages = body.get("_server_messages")
	if isinstance(raw_messages, str):
		try:
			parsed_messages = json.loads(raw_messages)
			if isinstance(parsed_messages, list):
				for entry in parsed_messages:
					if isinstance(entry, str):
						try:
							inner = json.loads(entry)
							if isinstance(inner, dict) and isinstance(inner.get("message"), str):
								text = inner["message"].strip()
								if text and len(text) <= 240:
									return text
						except ValueError:
							pass
		except ValueError:
			pass

	exc_msg = body.get("exception")
	if isinstance(exc_msg, str) and ":" in exc_msg:
		tail = exc_msg.split(":", 1)[1].strip()
		if tail and len(tail) <= 240 and "\n" not in tail:
			return tail
	return None


def _log_safe_failure(method_name: str, detail: str, *, status: int | None = None) -> None:
	"""Log outbound failure without ever recording tokens or sensitive headers."""
	frappe.logger("setu.feedback").warning(
		"Feedback intake call failed: method=%s status=%s detail=%s",
		method_name,
		status,
		detail,
	)


def _post(
	method_name: str,
	payload: dict[str, Any],
	*,
	site_id: str | None = None,
	site_token: str | None = None,
) -> dict[str, Any]:
	url = _method_url(method_name)
	headers: dict[str, str] = {
		"Accept": "application/json",
		"Content-Type": "application/json",
	}
	if site_id is not None or site_token is not None:
		if not site_id or not site_token:
			raise FeedbackClientError(
				_("Feedback connection credentials are missing. Reconnect in Settings → Feedback."),
				auth_expired=True,
			)
		headers[SITE_HEADER] = site_id
		headers[TOKEN_HEADER] = site_token

	try:
		# Stateless server-to-server call: no cookies, no redirects (never replay
		# X-Setu-Token onto a redirect target), bounded connect/read timeouts.
		response = requests.post(
			url,
			json=payload,
			headers=headers,
			timeout=(CONNECT_TIMEOUT_SECONDS, READ_TIMEOUT_SECONDS),
			allow_redirects=False,
		)
	except requests.Timeout:
		_log_safe_failure(method_name, "timeout")
		raise FeedbackClientError(
			_("Unoplat support took too long to respond. Your draft is saved — please try again."),
			retryable=True,
		)
	except requests.RequestException as exc:
		_log_safe_failure(method_name, type(exc).__name__)
		raise FeedbackClientError(
			_("Could not reach Unoplat support right now. Your draft is saved — please try again."),
			retryable=True,
		)

	status = response.status_code
	if 300 <= status < 400:
		_log_safe_failure(method_name, "unexpected_redirect", status=status)
		raise FeedbackClientError(
			_("Unoplat support returned an unexpected redirect. Please try again later."),
			status=status,
			retryable=True,
		)

	if status in (401, 403):
		_log_safe_failure(method_name, "auth_rejected", status=status)
		raise FeedbackClientError(
			_(
				"Feedback connection expired or was revoked. "
				"Ask your administrator to reconnect in Settings → Feedback."
			),
			status=status,
			auth_expired=True,
		)

	if status == 409:
		_log_safe_failure(method_name, "idempotency_conflict", status=status)
		raise FeedbackClientError(
			_(
				"This submission ID was already used for different feedback. "
				"Edit your draft or reopen the dialog to send a new submission."
			),
			status=status,
			conflict=True,
		)

	if status == 429:
		_log_safe_failure(method_name, "rate_limited", status=status)
		raise FeedbackClientError(
			_("Feedback limit reached for this site. Please try again later."),
			status=status,
			rate_limited=True,
		)

	if status >= 500:
		_log_safe_failure(method_name, "upstream_5xx", status=status)
		raise FeedbackClientError(
			_("Unoplat support is temporarily unavailable. Your draft is saved — please try again."),
			status=status,
			retryable=True,
		)

	if status >= 400:
		_log_safe_failure(method_name, "upstream_4xx", status=status)
		server_message = _extract_server_message(response)
		raise FeedbackClientError(
			server_message or _("Unoplat support could not accept this request. Please check your input."),
			status=status,
		)

	try:
		body = response.json()
	except ValueError:
		_log_safe_failure(method_name, "invalid_json", status=status)
		raise FeedbackClientError(
			_("Unoplat support returned an unreadable response. Please try again."),
			status=status,
			retryable=True,
		)

	message = body.get("message") if isinstance(body, dict) else None
	if not isinstance(message, dict):
		_log_safe_failure(method_name, "unexpected_shape", status=status)
		raise FeedbackClientError(
			_("Unoplat support returned an unexpected response. Please try again."),
			status=status,
			retryable=True,
		)
	return message


def post_start_enrollment(*, site_url: str, admin_email: str, setu_version: str) -> dict[str, Any]:
	data = _post(
		"start_enrollment",
		{
			"site_url": site_url,
			"admin_email": admin_email,
			"setu_version": setu_version,
		},
	)
	site_id = data.get("site_id")
	if not isinstance(site_id, str) or not _SITE_ID_RE.fullmatch(site_id):
		raise FeedbackClientError(
			_("Unoplat support returned an invalid enrollment ID. Please try again."),
			retryable=True,
		)
	return {
		"site_id": site_id,
		"expires_in": int(data.get("expires_in") or 900),
	}


def post_complete_enrollment(*, site_id: str, code: str) -> dict[str, Any]:
	data = _post(
		"complete_enrollment",
		{
			"site_id": site_id,
			"code": code,
		},
	)
	returned_site_id = data.get("site_id")
	site_token = data.get("site_token")
	verified_email = data.get("verified_email")
	if (
		not isinstance(returned_site_id, str)
		or returned_site_id != site_id
		or not isinstance(site_token, str)
		or not _TOKEN_RE.fullmatch(site_token)
		or not isinstance(verified_email, str)
		or not verified_email.strip()
	):
		raise FeedbackClientError(
			_("Unoplat support returned incomplete enrollment credentials. Please try again."),
			retryable=True,
		)
	return {
		"site_id": returned_site_id,
		"site_token": site_token,
		"verified_email": verified_email.strip(),
	}


def post_create_ticket(
	*,
	site_id: str,
	site_token: str,
	message_html: str,
	feedback_type: str,
	submission_id: str,
	setu_version: str,
	reporter_name: str,
	reporter_email: str,
) -> dict[str, str]:
	data = _post(
		"create_ticket",
		{
			"message_html": message_html,
			"feedback_type": feedback_type,
			"submission_id": submission_id,
			"setu_version": setu_version,
			"reporter_name": reporter_name,
			"reporter_email": reporter_email,
		},
		site_id=site_id,
		site_token=site_token,
	)
	ticket = data.get("ticket")
	subject = data.get("subject")
	if not isinstance(ticket, str) or not ticket.strip():
		raise FeedbackClientError(
			_("Unoplat support did not return a ticket number. Please try again."),
			retryable=True,
		)
	return {
		"ticket": ticket.strip(),
		"subject": subject.strip() if isinstance(subject, str) else "",
	}


def post_disconnect_site(*, site_id: str, site_token: str) -> None:
	_post("disconnect_site", {}, site_id=site_id, site_token=site_token)
