"""GitHub Issue and sub-issue calls for one installation's repository.

Reads and writes use githubkit's typed REST methods, so sync code never reads
raw JSON. A create whose reply cannot be read is uncertain: the next attempt
looks it up by its Task-name marker and the app bot as author instead of
creating it again. Issues endpoints also return pull requests; ``IssueData``
marks them and callers skip them.

Endpoints (API version 2022-11-28):

- ``GET/PATCH /repos/{owner}/{repo}/issues/{number}``, ``POST /repos/{owner}/{repo}/issues``
- ``GET /repos/{owner}/{repo}/issues`` (``state``, ``since``, ``sort``,
  ``direction``, ``labels``, ``creator``, ``per_page``, ``page``)
- ``GET /repos/{owner}/{repo}/labels/{name}``, ``POST /repos/{owner}/{repo}/labels``
  and ``POST /repos/{owner}/{repo}/issues/{number}/labels`` (which adds to the
  Issue's labels): the label every Issue published from Envision carries, and
  ``bug`` on a Bug Task's Issue.
- ``DELETE /repos/{owner}/{repo}/issues/{number}/labels/{name}``: takes ``bug`` off
  an Issue whose Task is no longer a Bug, leaving its other labels.
- ``GET/POST /repos/{owner}/{repo}/issues/{number}/sub_issues`` and
  ``DELETE /repos/{owner}/{repo}/issues/{number}/sub_issue``: the body names
  the child by its Issue **id**, not its number.
- ``GET /app`` (app JWT): the events the app is subscribed to.
- ``GET /repos/{owner}/{repo}``: whether the repository can still be read.
- GraphQL ``deleteIssue``, which takes the Issue's node id. REST has no equivalent.
- GraphQL ``node(id:) { ... on Issue { parent } }``: an Issue's current parent when
  REST's optional ``parent_issue_url`` is left out. ``GET .../issues/{number}/parent``
  documents no reply for "no parent", only 404 (Resource not found), which losing
  access looks like too (https://docs.github.com/en/rest/issues/sub-issues#get-parent-issue,
  https://docs.github.com/en/graphql/reference/objects#issue).
- ``GET/POST /repos/{owner}/{repo}/issues/{number}/comments`` and
  ``GET/PATCH/DELETE /repos/{owner}/{repo}/issues/comments/{comment_id}``: Issue
  comments (https://docs.github.com/en/rest/issues/comments?apiVersion=2022-11-28).
  A comment is found by its id across the whole repository, so ``CommentData``
  carries its Issue's number for the caller to check.
"""

import re
from datetime import datetime
from typing import Literal, TypedDict

from githubkit.compat import type_validate_json
from githubkit.utils import UNSET
from githubkit_schemas.v2022_11_28.models import Issue, IssueComment
from githubkit_schemas.v2022_11_28.types import ReposOwnerRepoIssuesIssueNumberPatchBodyType
from pydantic import BaseModel, Field, ValidationError

from setu.github import client, clock
from setu.github.client import GitHubError

FULL_NAME = re.compile(r"[A-Za-z0-9-]+/[A-Za-z0-9._-]+")
# ``parent_issue_url``: https://api.github.com/repos/{owner}/{repo}/issues/{number}
PARENT_URL = re.compile(r"/repos/([A-Za-z0-9-]+/[A-Za-z0-9._-]+)/issues/(\d+)$")
# A comment's ``issue_url`` ends with its Issue's number.
ISSUE_NUMBER_URL = re.compile(r"/issues/(\d+)$")
PAGE_SIZE = 100
# Marks the Issues Envision publishes; never synced, so removing it on GitHub
# changes nothing.
ENVISION_LABEL = "envision-erpnext"
ENVISION_LABEL_COLOR = "d4c5f9"
ENVISION_LABEL_DESCRIPTION = "Published from Envision (ERPNext)"
# A Bug Task carries GitHub's default ``bug`` label (setu.github.outbound.push_type);
# either that label or GitHub's own ``Bug`` Issue type makes an imported Task a Bug.
BUG_LABEL = "bug"
BUG_LABEL_COLOR = "d73a4a"
BUG_LABEL_DESCRIPTION = "Something isn't working"
DELETE_ISSUE = """
mutation DeleteIssue($issueId: ID!) {
  deleteIssue(input: {issueId: $issueId}) {
    clientMutationId
  }
}
"""
# ``Issue.parent`` is nullable: null, with no errors, is GitHub saying "no parent".
ISSUE_PARENT = """
query IssueParent($issueId: ID!) {
  node(id: $issueId) {
    ... on Issue {
      id
      parent {
        number
        repository {
          nameWithOwner
        }
      }
    }
  }
}
"""

IssueState = Literal["open", "closed"]


class IssueData(TypedDict):
	id: str
	node_id: str
	number: int
	title: str
	body: str
	state: IssueState
	# completed, not_planned, duplicate, reopened, or None.
	state_reason: str | None
	html_url: str
	created_at: str
	updated_at: str
	closed_at: str | None
	is_pull_request: bool
	author_login: str
	author_type: str
	# From ``sub_issues_summary``; None when GitHub did not send it.
	sub_issue_count: int | None
	# From ``parent_issue_url``: the parent's repository and number, or None
	# when the Issue has no parent (or GitHub did not send it).
	parent_full_name: str | None
	parent_number: int | None
	# Whether GitHub said: ``parent_issue_url`` is optional, and only null means no parent.
	parent_known: bool
	comment_count: int
	# The Issue's labels named ``bug`` in any case, as GitHub spells them.
	bug_labels: list[str]
	# GitHub's Issue type is named Bug (only sent where the repository has Issue types).
	bug_type: bool
	# Either of the two: the Task is a Bug.
	is_bug: bool


class ParentData(TypedDict):
	"""An Issue's parent as GitHub states it; both None for no parent."""

	full_name: str | None
	number: int | None


class ParentRepositoryNode(BaseModel):
	name_with_owner: str = Field(alias="nameWithOwner")


class ParentIssueNode(BaseModel):
	# Strict and positive: a parent named with no usable number must never read as "no parent".
	number: int = Field(strict=True, gt=0)
	repository: ParentRepositoryNode


class ChildIssueNode(BaseModel):
	id: str
	# Required, so a reply that leaves it out never reads as "no parent".
	parent: ParentIssueNode | None


class IssueParentReply(BaseModel):
	node: ChildIssueNode


class CommentData(TypedDict):
	id: str
	html_url: str
	body: str
	# The number from the comment's ``issue_url``, so a caller can check it is this Issue's.
	issue_number: int | None
	created_at: str
	updated_at: str
	# Empty for a deleted GitHub account.
	author_login: str
	author_type: str


class CommentPage(TypedDict):
	comments: list[CommentData]
	more: bool


class IssuePage(TypedDict):
	issues: list[IssueData]
	# Whether another page may follow (this one was full).
	more: bool


def repository_parts(full_name: str) -> tuple[str, str]:
	if not FULL_NAME.fullmatch(full_name or ""):
		raise GitHubError("The repository name is not valid. Refresh GitHub settings.")
	owner, repo = full_name.split("/", 1)
	return owner, repo


def get_issue(installation_id: str, full_name: str, number: int) -> IssueData:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	return issue_data(
		client.installation_call(
			installation_id, github.rest(client.API_VERSION).issues.get, owner, repo, number
		)
	)


def get_parent(installation_id: str, node_id: str) -> ParentData:
	"""The Issue's current parent, from GraphQL's ``Issue.parent``, for when REST's
	optional ``parent_issue_url`` says nothing. Read by node id, so it is this Issue.
	Any GraphQL error fails the read, even beside partial data, and so does a reply
	that leaves the parent out or names another node: only a stated null is no parent."""
	reply = client.installation_query(installation_id, ISSUE_PARENT, {"issueId": node_id}, IssueParentReply)
	if reply.node.id != node_id:
		raise GitHubError("GitHub returned another Issue when asked for this Issue's parent.")
	parent = reply.node.parent
	if parent is None:
		return {"full_name": None, "number": None}
	if not FULL_NAME.fullmatch(parent.repository.name_with_owner):
		raise GitHubError(client.INVALID)
	return {"full_name": parent.repository.name_with_owner, "number": parent.number}


def create_issue(installation_id: str, full_name: str, title: str, body: str) -> IssueData:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	response = client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.create,
		owner,
		repo,
		data={"title": title, "body": body, "labels": [ENVISION_LABEL]},
	)
	try:
		return issue_data(response.parsed_data)
	except ValidationError, GitHubError:
		raise GitHubError("GitHub returned an invalid Issue.", uncertain=True) from None


def update_issue(
	installation_id: str, full_name: str, number: int, patch: ReposOwnerRepoIssuesIssueNumberPatchBodyType
) -> IssueData:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	response = client.installation_write(
		installation_id, github.rest(client.API_VERSION).issues.update, owner, repo, number, data=patch
	)
	# The reply is the Issue plus ``suggestions``, which sync never reads. Read it
	# as an Issue so a suggestion value the schema does not know cannot fail it.
	try:
		return issue_data(type_validate_json(Issue, response.content))
	except ValidationError:
		raise GitHubError("GitHub returned an invalid Issue.") from None


def delete_issue(installation_id: str, node_id: str) -> None:
	"""Delete an Issue for good. A missing Issue raises with status 404."""
	client.installation_mutation(installation_id, DELETE_ISSUE, {"issueId": node_id})


def check_repository(installation_id: str, full_name: str) -> None:
	"""Raise unless this installation can read the repository."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	client.installation_check(installation_id, github.rest(client.API_VERSION).repos.get, owner, repo)


def state_patch(status: str | None) -> ReposOwnerRepoIssuesIssueNumberPatchBodyType:
	"""The Issue state for a Task status (docs/adr/0008). Any status that is not
	Completed or Cancelled is an open Issue."""
	if status == "Completed":
		return {"state": "closed", "state_reason": "completed"}
	if status == "Cancelled":
		return {"state": "closed", "state_reason": "not_planned"}
	return {"state": "open"}


def list_issues(
	installation_id: str,
	full_name: str,
	*,
	state: Literal["open", "closed", "all"],
	sort: Literal["created", "updated", "comments"],
	direction: Literal["asc", "desc"],
	page: int,
	labels: str | None = None,
	creator: str | None = None,
	since: datetime | None = None,
) -> IssuePage:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	result = client.installation_call(
		installation_id,
		github.rest(client.API_VERSION).issues.list_for_repo,
		owner,
		repo,
		state=state,
		sort=sort,
		direction=direction,
		labels=labels if labels is not None else UNSET,
		creator=creator if creator is not None else UNSET,
		since=since if since is not None else UNSET,
		per_page=PAGE_SIZE,
		page=page,
	)
	return {"issues": [issue_data(item) for item in result], "more": len(result) >= PAGE_SIZE}


def ensure_label(
	installation_id: str,
	full_name: str,
	name: str = ENVISION_LABEL,
	color: str = ENVISION_LABEL_COLOR,
	description: str = ENVISION_LABEL_DESCRIPTION,
) -> None:
	"""Create a label (the Envision one by default) in the repository unless it is
	there. GitHub does not document what an Issue create does with a missing label.
	GitHub matches label names without case, so an existing ``Bug`` counts."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	try:
		client.installation_call(
			installation_id, github.rest(client.API_VERSION).issues.get_label, owner, repo, name
		)
		return
	except GitHubError as exc:
		if exc.status != 404:
			raise
	try:
		client.installation_write(
			installation_id,
			github.rest(client.API_VERSION).issues.create_label,
			owner,
			repo,
			data={"name": name, "color": color, "description": description},
		)
	except GitHubError as exc:
		# Created meanwhile by another worker.
		if exc.status != 422:
			raise


def add_label(installation_id: str, full_name: str, number: int, name: str) -> None:
	"""Add one label to the Issue, keeping the labels it has."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.add_labels,
		owner,
		repo,
		number,
		data={"labels": [name]},
	)


def remove_label(installation_id: str, full_name: str, number: int, name: str) -> None:
	"""Take one label off the Issue, keeping the others. Already off is done: GitHub
	replies 404 for a label the Issue does not have."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	try:
		client.installation_write(
			installation_id,
			github.rest(client.API_VERSION).issues.remove_label,
			owner,
			repo,
			number,
			name,
		)
	except GitHubError as exc:
		if exc.status != 404:
			raise


def list_sub_issues(installation_id: str, full_name: str, number: int) -> list[IssueData]:
	"""Every sub-issue of an Issue, open and closed, all pages."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	found: list[IssueData] = []
	page = 1
	while True:
		result = client.installation_call(
			installation_id,
			github.rest(client.API_VERSION).issues.list_sub_issues,
			owner,
			repo,
			number,
			per_page=PAGE_SIZE,
			page=page,
		)
		found.extend(issue_data(item) for item in result)
		if len(result) < PAGE_SIZE or page >= 50:
			return found
		page += 1


def add_sub_issue(installation_id: str, full_name: str, parent_number: int, child_id: str) -> None:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	# replace_parent moves a child that already has another parent.
	client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.add_sub_issue,
		owner,
		repo,
		parent_number,
		data={"sub_issue_id": int(child_id), "replace_parent": True},
	)


def remove_sub_issue(installation_id: str, full_name: str, parent_number: int, child_id: str) -> None:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.remove_sub_issue,
		owner,
		repo,
		parent_number,
		data={"sub_issue_id": int(child_id)},
	)


def get_comment(installation_id: str, full_name: str, comment_id: str) -> CommentData:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	return comment_data(
		client.installation_call(
			installation_id, github.rest(client.API_VERSION).issues.get_comment, owner, repo, int(comment_id)
		)
	)


def list_comments(installation_id: str, full_name: str, number: int, page: int) -> CommentPage:
	"""One page of an Issue's comments, oldest first (GitHub's order for this endpoint)."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	result = client.installation_call(
		installation_id,
		github.rest(client.API_VERSION).issues.list_comments,
		owner,
		repo,
		number,
		per_page=PAGE_SIZE,
		page=page,
	)
	return {"comments": [comment_data(item) for item in result], "more": len(result) >= PAGE_SIZE}


def create_comment(installation_id: str, full_name: str, number: int, body: str) -> CommentData:
	"""A reply that can't be read leaves the create uncertain, as for an Issue."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	response = client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.create_comment,
		owner,
		repo,
		number,
		data={"body": body},
	)
	try:
		return comment_data(response.parsed_data)
	except ValidationError, GitHubError:
		raise GitHubError("GitHub returned an invalid comment.", uncertain=True) from None


def update_comment(installation_id: str, full_name: str, comment_id: str, body: str) -> None:
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.update_comment,
		owner,
		repo,
		int(comment_id),
		data={"body": body},
	)


def delete_comment(installation_id: str, full_name: str, comment_id: str) -> None:
	"""A missing comment raises with status 404."""
	owner, repo = repository_parts(full_name)
	github = client.installation_client(installation_id)
	client.installation_write(
		installation_id,
		github.rest(client.API_VERSION).issues.delete_comment,
		owner,
		repo,
		int(comment_id),
	)


def comment_data(comment: IssueComment) -> CommentData:
	number = ISSUE_NUMBER_URL.search(comment.issue_url)
	return {
		"id": str(comment.id),
		"html_url": comment.html_url,
		"body": comment.body if isinstance(comment.body, str) else "",
		"issue_number": int(number.group(1)) if number else None,
		"created_at": clock.iso(comment.created_at),
		"updated_at": clock.iso(comment.updated_at),
		"author_login": comment.user.login if comment.user is not None else "",
		"author_type": comment.user.type if comment.user is not None else "",
	}


def subscribed_events() -> list[str]:
	github = client.app_client()
	app = client.app_call(github.rest(client.API_VERSION).apps.get_authenticated)
	if app is None:
		raise GitHubError("GitHub returned an invalid app description.")
	return sorted(app.events)


def issue_data(issue: Issue) -> IssueData:
	if issue.state not in ("open", "closed"):
		raise GitHubError("GitHub returned an invalid Issue.")
	parent = PARENT_URL.search(issue.parent_issue_url) if isinstance(issue.parent_issue_url, str) else None
	return {
		"id": str(issue.id),
		"node_id": issue.node_id,
		"number": issue.number,
		"title": issue.title,
		"body": "" if issue.body is UNSET or issue.body is None else issue.body,
		"state": "open" if issue.state == "open" else "closed",
		"state_reason": None if issue.state_reason is UNSET else issue.state_reason or None,
		"html_url": issue.html_url,
		"created_at": clock.iso(issue.created_at),
		"updated_at": clock.iso(issue.updated_at),
		"closed_at": clock.iso(issue.closed_at) if issue.closed_at is not None else None,
		"is_pull_request": issue.pull_request is not UNSET,
		"author_login": issue.user.login if issue.user is not None else "",
		"author_type": issue.user.type if issue.user is not None else "",
		"sub_issue_count": (
			issue.sub_issues_summary.total
			if issue.sub_issues_summary is not UNSET and issue.sub_issues_summary is not None
			else None
		),
		"parent_full_name": parent.group(1) if parent else None,
		"parent_number": int(parent.group(2)) if parent else None,
		"parent_known": issue.parent_issue_url is None or parent is not None,
		"comment_count": issue.comments,
		**bug_marks(issue),
	}


class BugMarks(TypedDict):
	bug_labels: list[str]
	bug_type: bool
	is_bug: bool


def bug_marks(issue: Issue) -> BugMarks:
	"""What says the Issue is a bug: a ``bug`` label, whatever its case, or GitHub's
	Issue type named Bug."""
	labels = []
	for label in issue.labels:
		name = label if isinstance(label, str) else label.name
		if isinstance(name, str) and name.strip().casefold() == BUG_LABEL:
			labels.append(name)
	issue_type = issue.type
	bug_type = (
		issue_type is not UNSET and issue_type is not None and issue_type.name.strip().casefold() == BUG_LABEL
	)
	return {"bug_labels": labels, "bug_type": bug_type, "is_bug": bool(labels) or bug_type}
