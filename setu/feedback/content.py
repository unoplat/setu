"""Feedback content normalization, image-URL filtering, and validation."""

from __future__ import annotations

import ipaddress
import re
from typing import TypedDict
from urllib.parse import urlsplit
from uuid import UUID

import frappe
from bs4 import BeautifulSoup
from frappe import _

ALLOWED_FEEDBACK_TYPES = ("Bug", "Idea", "Other")
MAX_HTML_BYTES = 256 * 1024
MAX_VISIBLE_CHARS = 3000
MAX_SUBJECT_CHARS = 140

_UUID_CANONICAL_RE = re.compile(
	r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)
_ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d\ufeff]")
_WHITESPACE_RE = re.compile(r"\s+")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_PRIVATE_HOST_SUFFIXES = (".localhost", ".local", ".internal", ".home.arpa")


class ValidatedFeedback(TypedDict):
	feedback_type: str
	message_html: str
	visible_text: str
	removed_images: int


def validate_submission_id(raw: object) -> str:
	"""Validate and canonicalize a 36-character lowercase UUID."""
	if not isinstance(raw, str) or not _UUID_CANONICAL_RE.fullmatch(raw):
		frappe.throw(_("Invalid submission ID. Please try again."), frappe.ValidationError)
	try:
		return str(UUID(raw))
	except ValueError:
		frappe.throw(_("Invalid submission ID. Please try again."), frappe.ValidationError)


def validate_feedback_type(raw: object) -> str:
	value = raw.strip() if isinstance(raw, str) else ""
	if value not in ALLOWED_FEEDBACK_TYPES:
		frappe.throw(_("Choose Bug, Idea, or Other for your feedback."), frappe.ValidationError)
	return value


def _normalize_text(text: str) -> str:
	cleaned = text.replace("\u00a0", " ")
	cleaned = _ZERO_WIDTH_RE.sub("", cleaned)
	cleaned = _CONTROL_CHARS_RE.sub("", cleaned)
	return _WHITESPACE_RE.sub(" ", cleaned).strip()


def normalize_visible_text(html: str) -> str:
	"""Extract normalized visible text from editor HTML.

	Matches the frontend counter in `frontend/src/lib/feedback.ts`.
	"""
	if not html:
		return ""
	soup = BeautifulSoup(html, "html.parser")
	for tag in soup(["script", "style"]):
		tag.decompose()
	return _normalize_text(soup.get_text(" "))


def _is_reachable_public_image_url(src: str, site_host: str | None) -> bool:
	raw = (src or "").strip()
	if not raw:
		return False
	parsed = urlsplit(raw)
	if parsed.scheme.lower() != "https" or not parsed.hostname:
		return False
	if parsed.username or parsed.password:
		return False
	host = parsed.hostname.lower().rstrip(".")
	if not host or host == "localhost" or host.endswith(_PRIVATE_HOST_SUFFIXES):
		return False
	if site_host and host == site_host:
		return False
	try:
		ip = ipaddress.ip_address(host)
	except ValueError:
		# Domain name must contain at least one dot (rejects bare internal hostnames like `redis`).
		return "." in host
	return ip.is_global


def _current_site_host() -> str | None:
	candidates = (
		frappe.conf.get("host_name"),
		getattr(frappe.local, "site", None),
	)
	for candidate in candidates:
		if not candidate:
			continue
		parsed = urlsplit(candidate if "://" in candidate else f"https://{candidate}")
		if parsed.hostname:
			return parsed.hostname.lower().rstrip(".")
	return None


def strip_unreachable_images(html: str) -> tuple[str, int, int]:
	"""Drop local/private/non-HTTPS `<img>` tags that Unoplat's server cannot reach."""
	if not html or "<img" not in html.lower():
		return html, 0, 0
	site_host = _current_site_host()
	soup = BeautifulSoup(html, "html.parser")
	kept = 0
	removed = 0
	for img in list(soup.find_all("img")):
		src = img.get("src")
		if isinstance(src, str) and _is_reachable_public_image_url(src, site_host):
			kept += 1
		else:
			img.decompose()
			removed += 1
	return str(soup), kept, removed


def validate_submission_content(message_html: object, feedback_type: object) -> ValidatedFeedback:
	"""Validate feedback type, byte size, visible-text length, and image reachability."""
	clean_type = validate_feedback_type(feedback_type)
	if not isinstance(message_html, str):
		frappe.throw(_("Write your feedback before sending."), frappe.ValidationError)

	raw_html = _CONTROL_CHARS_RE.sub("", message_html).strip()
	if len(raw_html.encode("utf-8")) > MAX_HTML_BYTES:
		frappe.throw(
			_("Your feedback is too large to send. Shorten it and try again."),
			frappe.ValidationError,
		)

	cleaned_html, kept_images, removed_images = strip_unreachable_images(raw_html)
	visible_text = normalize_visible_text(cleaned_html)

	if len(visible_text) > MAX_VISIBLE_CHARS:
		frappe.throw(
			_("Keep feedback under {0} characters.").format(MAX_VISIBLE_CHARS),
			frappe.ValidationError,
		)

	if not visible_text and kept_images == 0:
		if removed_images > 0:
			frappe.throw(
				_(
					"Local or private images cannot be sent to Unoplat support. "
					"Add a description or use a public HTTPS image link."
				),
				frappe.ValidationError,
			)
		frappe.throw(_("Write your feedback before sending."), frappe.ValidationError)

	return {
		"feedback_type": clean_type,
		"message_html": cleaned_html,
		"visible_text": visible_text,
		"removed_images": removed_images,
	}
