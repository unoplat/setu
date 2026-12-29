"""Pull requests as the signed-in user sees them: their GitHub token, on their Project's repository.

Never use an installation token here. The browser names a Project and a pull request
number, never a repository; the repository comes from the Project's route.
"""

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import partial
from typing import Never

import frappe
import pydantic
from frappe import _
from githubkit import GitHub, Response, TokenAuthStrategy

from setu.github import client, issues, projects, store, user_auth
from setu.github.client import GitHubError


@dataclass(frozen=True)
class Repository:
	id: str
	owner: str
	name: str

	@property
	def full_name(self) -> str:
		return f"{self.owner}/{self.name}"


@dataclass(frozen=True)
class Viewer:
	"""A signed-in user's GitHub access. Hold on to ``github`` while using its sub-clients:
	githubkit's keep only a weak reference to it."""

	github: GitHub[TokenAuthStrategy]
	github_id: str

	def query[M: pydantic.BaseModel](
		self,
		query: str,
		variables: dict[str, client.JSONValue],
		model: type[M],
		optional: frozenset[str] = frozenset(),
	) -> tuple[M, set[str]]:
		return client.user_query(self.github, query, variables, model, optional=optional)


def connect() -> Viewer:
	token, github_id = user_auth.access_token()
	return Viewer(client.new_client(TokenAuthStrategy(token)), github_id)


def send[T, J](writes: bool, call: Callable[[], Response[T, J]]) -> Response[T, J]:
	"""A request with the user's own token. A 401 means that token was refused:
	retrying it as is can't help, and would resend a write."""
	return client.send(None, writes, call, retry_unauthorized=False)


def readable_project(project: str, *, write: bool = False):
	doc = frappe.get_doc("Project", project)
	doc.check_permission("read")
	if write:
		doc.check_permission("write")
	return doc


def project_repository(doc) -> Repository:
	"""The repository a permission-checked Project is routed to, if pull requests can be read
	there now. Issue sync may be off, and so may the repository's Issues."""
	route = projects.route_for(project=doc.name, needs_issues=False)
	reason = route["inactive_reason"] if route else "not_connected"
	if not route or reason:
		frappe.throw(projects.inactive_message(reason))
	owner, name = issues.repository_parts(route["repository_row"].full_name)
	return Repository(id=route["repository"], owner=owner, name=name)


def require_same_repository(repository: Repository, database_id: int) -> None:
	"""A renamed repository's former path can be taken over by a different repository."""
	if str(database_id) != repository.id:
		frappe.throw(_("This repository has changed. Refresh the GitHub connection."), frappe.PermissionError)


@contextmanager
def errors(title: str, project: str, failed: str) -> Iterator[None]:
	"""GitHub failures as the reader's message. Anything unexpected is logged without
	its locals (they hold the user's token) and reported plainly, never as a bare 500."""
	try:
		yield
	except GitHubError as exc:
		throw_github_error(exc)
	except frappe.ValidationError, frappe.PermissionError:
		# Our own frappe.throw: already a message for the reader.
		raise
	except Exception as exc:
		log = store.log_safe(exc, title, "Project", project)
		if log:
			failed += " " + _("If it keeps happening, ask an admin to check Error Log {0}.").format(log)
		frappe.throw(failed)


def throw_github_error(exc: GitHubError) -> Never:
	if exc.uncertain:
		frappe.throw(_("GitHub did not confirm the review. Check the pull request before submitting again."))
	if exc.rate_limited:
		frappe.throw(_("GitHub's rate limit was reached. Try again later."))
	if exc.status == 301:
		frappe.throw(_("This repository has moved. Refresh the GitHub connection."))
	if exc.status == 401:
		frappe.throw(_("Reconnect your personal GitHub account in Settings to use pull requests."))
	if exc.status in (403, 404):
		frappe.throw(
			_("Your GitHub account or the GitHub App can't open this on GitHub, or it no longer exists."),
			frappe.PermissionError,
		)
	if exc.status == 422:
		frappe.throw(
			_(
				"GitHub declined this review. Check your comments, the latest diff and any pending review on GitHub."
			)
		)
	frappe.throw(_(str(exc)))
