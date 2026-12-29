"""A project's pull requests, read live from GitHub with the viewer's own token.

POST although they only read: a token refresh commits, which a GET must not.
"""

import frappe
from frappe import _

from setu.access import envision_endpoint
from setu.github import pull_views, pulls, viewer


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def list_pulls(project: str, cursor: str | None = None) -> dict:
	"""A page of the repository's open pull requests, the latest updated first."""
	frappe.local.response_headers.set("Cache-Control", "private, no-store")
	doc = viewer.readable_project(project)
	with viewer.errors(
		"GitHub pull requests could not be listed",
		doc.name,
		_("Envision couldn't load pull requests from GitHub. Try again."),
	):
		repository = viewer.project_repository(doc)
		return pull_views.list_open(viewer.connect(), repository, cursor or None)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def get_pull(project: str, number: int) -> dict:
	"""One pull request of the project's repository, open or not."""
	frappe.local.response_headers.set("Cache-Control", "private, no-store")
	doc = viewer.readable_project(project)
	with viewer.errors(
		"GitHub pull request could not be opened",
		doc.name,
		_("Envision couldn't load this pull request from GitHub. Try again."),
	):
		repository = viewer.project_repository(doc)
		pull = pull_views.get(viewer.connect(), repository, number)
	return {**pull, "linked_tasks": pulls.linked_tasks(doc.name, number)}
