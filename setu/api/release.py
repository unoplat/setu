"""What's new: installed version, newer releases and their notes."""

import frappe

from setu import releases
from setu.access import envision_endpoint


@frappe.whitelist(methods=["GET"])
@envision_endpoint("user")
def get_whats_new() -> dict:
	"""Release notes for the What's new dialog.

	Works without the GitHub integration: newer releases come from GitHub's
	public Releases API (no token), and the bundled CHANGELOG.md is used when
	GitHub can't be reached.
	"""
	return releases.get_whats_new()
