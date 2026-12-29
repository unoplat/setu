"""Read and review a pull request's diff as the signed-in user.

Private PR data never enters the installation-backed Task projection or a shared cache."""

from functools import partial
from typing import Literal

import frappe
from frappe import _
from githubkit_schemas.v2022_11_28.types import ReposOwnerRepoPullsPullNumberReviewsPostBodyType
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from setu.access import envision_endpoint
from setu.github import client, viewer
from setu.github.client import GitHubError

PAGE_SIZE = 100
MAX_PAGES = 3
MAX_PATCH_BYTES = 4 * 1024 * 1024


class InlineComment(BaseModel):
	model_config = ConfigDict(extra="forbid", strict=True)
	path: str = Field(min_length=1, max_length=4096)
	line: int = Field(gt=0)
	side: Literal["LEFT", "RIGHT"]
	body: str = Field(min_length=1, max_length=65536)


def open_pull(doc, number: int):
	"""The pull request in the Project's repository, as this user can open it."""
	repository = viewer.project_repository(doc)
	reader = viewer.connect()
	args = (repository.owner, repository.name, number)
	pr = client.parsed(viewer.send(False, partial(pulls_api(reader).get, *args)))
	viewer.require_same_repository(repository, pr.base.repo.id)
	return reader, args, pr


def pulls_api(reader: viewer.Viewer):
	return reader.github.rest(client.API_VERSION).pulls


class ReviewComment(BaseModel):
	# GitHub returns null for outdated lines and positions. The generated REST
	# model only permits integers or missing fields, so project the fields we use.
	id: int
	path: str
	line: int | None = None
	side: Literal["LEFT", "RIGHT"] | None = None
	body: str
	in_reply_to_id: int | None = None
	user: dict | None = None


COMMENTS = TypeAdapter(list[ReviewComment])


class ThreadRoot(ReviewComment):
	pull_request_url: str


def thread_root(response) -> ThreadRoot:
	try:
		return ThreadRoot.model_validate_json(response.raw_response.content)
	except ValidationError:
		raise GitHubError(client.INVALID) from None


def comment_page(response) -> list[ReviewComment]:
	try:
		return COMMENTS.validate_json(response.raw_response.content)
	except ValidationError:
		raise GitHubError(client.INVALID) from None


def pages(method, args, parse=client.parsed):
	"""Bound a single interactive request. Never follow a pagination URL with the user's token."""
	rows = []
	for page in range(1, MAX_PAGES + 1):
		response = viewer.send(False, partial(method, *args, per_page=PAGE_SIZE, page=page))
		rows.extend(parse(response))
		if "next" not in response.raw_response.links:
			return rows, False
	return rows, True


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def get_review(project: str, number: int) -> dict:
	"""Ask GitHub as this user on every open, including for previously seen files."""
	frappe.local.response_headers.set("Cache-Control", "private, no-store")
	doc = viewer.readable_project(project)
	with viewer.errors(
		"GitHub review could not be opened",
		doc.name,
		_("Envision couldn't load this review from GitHub. Try again."),
	):
		reader, args, pr = open_pull(doc, number)
		api = pulls_api(reader)
		files, more_files = pages(api.list_files, args)
		comments, more_comments = pages(api.list_review_comments, args, comment_page)
		# File pages address the moving PR, not a pinned commit. Discard a mixed snapshot.
		latest = client.parsed(viewer.send(False, partial(api.get, *args)))
	if latest.head.sha != pr.head.sha or latest.base.sha != pr.base.sha:
		frappe.throw(_("The pull request changed while loading. Reopen it to see the latest diff."))
	truncated = more_files or more_comments or len(files) < pr.changed_files
	remaining = MAX_PATCH_BYTES
	entries = []
	for file in files:
		entry = file.model_dump(
			include={"filename", "previous_filename", "status", "additions", "deletions"}, exclude_unset=True
		)
		if file.patch:
			size = len(file.patch.encode())
			if size <= remaining:
				entry["patch"] = file.patch
				remaining -= size
			else:
				truncated = True
		entries.append(entry)
	return {
		"reviewer_id": reader.github_id,
		"can_submit": bool(doc.has_permission("write")),
		"state": "merged" if latest.merged else latest.state,
		"head": latest.head.sha,
		"files": entries,
		"truncated": truncated,
		"comments": [
			{
				"id": comment.id,
				"path": comment.path,
				"line": comment.line or None,
				"side": comment.side or None,
				"body": comment.body,
				"author": (comment.user or {}).get("login") or "ghost",
				"in_reply_to_id": comment.in_reply_to_id or None,
			}
			for comment in comments
		],
	}


def review_payload(
	head: str, event: str, body: str, comments: list[dict] | str
) -> ReposOwnerRepoPullsPullNumberReviewsPostBodyType:
	if event not in ("COMMENT", "APPROVE", "REQUEST_CHANGES"):
		frappe.throw(_("Choose Comment, Approve or Request changes."))
	if len(body) > 65536:
		frappe.throw(_("The review message is too long."))
	if isinstance(comments, str):
		try:
			comments = frappe.parse_json(comments)
		except ValueError:
			frappe.throw(_("Invalid review comments."))
	if not isinstance(comments, list) or len(comments) > 100:
		frappe.throw(_("Submit at most 100 inline comments in one review."))
	try:
		drafts = [InlineComment.model_validate(item) for item in comments]
	except ValidationError:
		frappe.throw(_("Each inline comment needs a file, line, side and message."))
	if any(not draft.body.strip() for draft in drafts):
		frappe.throw(_("Remove blank inline comments before submitting your review."))
	if not body.strip() and (event == "REQUEST_CHANGES" or (event == "COMMENT" and not drafts)):
		frappe.throw(_("Enter a review message."))
	payload: ReposOwnerRepoPullsPullNumberReviewsPostBodyType = {"commit_id": head, "event": event}
	if body.strip():
		payload["body"] = body
	if drafts:
		payload["comments"] = [draft.model_dump() for draft in drafts]
	return payload


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def submit_review(
	project: str, number: int, head: str, reviewer_id: str, event: str, body: str, comments: list[dict] | str
) -> dict:
	"""One GitHub review, pinned to the reviewed commit. Never retry an uncertain POST."""
	doc = viewer.readable_project(project, write=True)
	payload = review_payload(head, event, body, comments)
	with viewer.errors(
		"GitHub review could not be submitted",
		doc.name,
		_("Envision couldn't confirm your review. Check the pull request on GitHub before submitting again."),
	):
		reader, args, pr = open_pull(doc, number)
		if reader.github_id != reviewer_id:
			frappe.throw(_("Your GitHub account changed. Reopen the review."), frappe.PermissionError)
		if pr.state != "open":
			frappe.throw(_("This pull request is no longer open."))
		if pr.head.sha != head:
			frappe.throw(_("New commits were pushed. Review the latest diff before submitting."))
		api = pulls_api(reader)
		result = viewer.send(True, partial(api.create_review, *args, data=payload))
	# The write succeeded even if GitHub adds fields our pinned schema doesn't know.
	return {"url": result.json().get("html_url") or pr.html_url}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def reply_to_thread(project: str, number: int, reviewer_id: str, comment_id: int, body: str) -> dict:
	"""Reply to a review thread now, as this user, outside any review (as github.com's
	"Reply" box does). GitHub threads replies under the thread's first comment only."""
	doc = viewer.readable_project(project, write=True)
	if not isinstance(body, str) or not body.strip():
		frappe.throw(_("Enter a reply."))
	if len(body) > 65536:
		frappe.throw(_("The reply is too long."))
	comment_id = int(comment_id)
	with viewer.errors(
		"GitHub review reply could not be posted",
		doc.name,
		_("Envision couldn't confirm your reply. Check the pull request on GitHub before replying again."),
	):
		reader, args, pr = open_pull(doc, number)
		if reader.github_id != reviewer_id:
			frappe.throw(_("Your GitHub account changed. Reopen the review."), frappe.PermissionError)
		if pr.locked:
			frappe.throw(_("This conversation is locked on GitHub."))
		api = pulls_api(reader)
		# The comment must start a thread on this pull request, not be a reply or
		# belong to another one: GitHub answers a reply-to-a-reply with a 404.
		# Outdated comments have null lines, which githubkit's model refuses: read our own.
		root = thread_root(viewer.send(False, partial(api.get_review_comment, args[0], args[1], comment_id)))
		if root.in_reply_to_id or not root.pull_request_url.endswith(f"/pulls/{args[2]}"):
			frappe.throw(_("Reply to the first comment of a thread on this pull request."))
		result = viewer.send(
			True,
			partial(api.create_reply_for_review_comment, *args, comment_id, data={"body": body.strip()}),
		)
	reply = result.json()
	return {
		"id": reply.get("id"),
		"path": reply.get("path") or root.path,
		"line": reply.get("line") or None,
		"side": reply.get("side") or None,
		"body": reply.get("body") or body.strip(),
		"author": (reply.get("user") or {}).get("login") or "ghost",
		"in_reply_to_id": comment_id,
	}
