"""The current user's GitHub identity, independent of site and project administration."""

import frappe
from frappe import _

from setu.access import envision_endpoint
from setu.github import user_auth
from setu.github.client import GitHubError


@frappe.whitelist(methods=["GET"])
@envision_endpoint("user")
def status() -> dict:
	frappe.local.response_headers.set("Cache-Control", "private, no-store")
	return user_auth.status()


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def connect(return_to: str = "") -> dict:
	try:
		return {"url": user_auth.start(return_to)}
	except GitHubError as exc:
		frappe.throw(_(str(exc)))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def disconnect() -> dict:
	return {"revoked": user_auth.disconnect()}
