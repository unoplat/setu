"""Private PR data never enters the installation-backed Task projection or a shared cache."""

from collections.abc import Iterator
from contextlib import contextmanager
from functools import partial
from typing import Literal, Never

import frappe
from frappe import _
from githubkit import TokenAuthStrategy
from githubkit_schemas.v2022_11_28.types import ReposOwnerRepoPullsPullNumberReviewsPostBodyType
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from setu.access import envision_endpoint
from setu.api.task import task_doc
from setu.github import client, issues, pulls, store, user_auth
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


def review_error(exc: GitHubError) -> Never:
	if exc.uncertain:
		frappe.throw(_("GitHub did not confirm the review. Check the pull request before submitting again."))
	if exc.rate_limited:
		frappe.throw(_("GitHub's rate limit was reached. Try again later."))
	if exc.status == 401:
		frappe.throw(_("Reconnect your personal GitHub account in Settings to review this pull request."))
	if exc.status in (403, 404):
		frappe.throw(
			_("Your GitHub account or the GitHub App lacks access to this pull request or action."),
			frappe.PermissionError,
		)
	if exc.status == 422:
		frappe.throw(
			_(
				"GitHub declined this review. Check your comments, the latest diff and any pending review on GitHub."
			)
		)
	frappe.throw(_(str(exc)))


@contextmanager
def github_errors(title: str, task: str, failed: str) -> Iterator[None]:
	"""GitHub failures as the reader's message. Anything unexpected is logged without
	its locals (they hold the user's token) and reported plainly, never as a bare 500."""
	try:
		yield
	except GitHubError as exc:
		review_error(exc)
	except frappe.ValidationError, frappe.PermissionError:
		# Our own frappe.throw: already a message for the reader.
		raise
	except Exception as exc:
		log = store.log_safe(exc, title, "Task", task)
		if log:
			failed += " " + _("If it keeps happening, ask an admin to check Error Log {0}.").format(log)
		frappe.throw(failed)


def user_send(writes: bool, call):
	"""A request with the user's own token. A 401 means that token was refused:
	retrying it as is can't help, and would resend a write."""
	return client.send(None, writes, call, retry_unauthorized=False)


def open_pull(task, number: int):
	# Resolve by Task + PR number, not an arbitrary repository supplied by the browser.
	full_name, repository_id = pulls.resolve(task, number)
	owner, repo = issues.repository_parts(full_name)
	token, reviewer_id = user_auth.access_token()
	github = client.new_client(TokenAuthStrategy(token))
	api = github.rest(client.API_VERSION).pulls
	args = (owner, repo, number)
	pr = client.parsed(user_send(False, partial(api.get, *args)))
	# A renamed repository's former path can be taken over by a different repository.
	if str(pr.base.repo.id) != repository_id:
		frappe.throw(_("This repository has changed. Refresh the GitHub connection."), frappe.PermissionError)
	# Return github itself: githubkit's REST sub-clients hold only a weakref to it.
	return github, args, pr, reviewer_id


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
		response = user_send(False, partial(method, *args, per_page=PAGE_SIZE, page=page))
		rows.extend(parse(response))
		if "next" not in response.raw_response.links:
			return rows, False
	return rows, True


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def get_review(task: str, number: int) -> dict:
	"""Ask GitHub as this user on every open, including for previously seen files."""
	frappe.local.response_headers.set("Cache-Control", "private, no-store")
	doc = task_doc(task)
	with github_errors(
		"GitHub review could not be opened",
		doc.name,
		_("Envision couldn't load this review from GitHub. Try again."),
	):
		github, args, pr, reviewer_id = open_pull(doc, number)
		api = github.rest(client.API_VERSION).pulls
		files, more_files = pages(api.list_files, args)
		comments, more_comments = pages(api.list_review_comments, args, comment_page)
		# File pages address the moving PR, not a pinned commit. Discard a mixed snapshot.
		latest = client.parsed(user_send(False, partial(api.get, *args)))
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
		"title": latest.title,
		"reviewer_id": reviewer_id,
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
	task: str, number: int, head: str, reviewer_id: str, event: str, body: str, comments: list[dict] | str
) -> dict:
	"""One GitHub review, pinned to the reviewed commit. Never retry an uncertain POST."""
	doc = task_doc(task, "write")
	doc.check_permission("read")
	payload = review_payload(head, event, body, comments)
	with github_errors(
		"GitHub review could not be submitted",
		doc.name,
		_("Envision couldn't confirm your review. Check the pull request on GitHub before submitting again."),
	):
		github, args, pr, current_id = open_pull(doc, number)
		if current_id != reviewer_id:
			frappe.throw(_("Your GitHub account changed. Reopen the review."), frappe.PermissionError)
		if pr.state != "open":
			frappe.throw(_("This pull request is no longer open."))
		if pr.head.sha != head:
			frappe.throw(_("New commits were pushed. Review the latest diff before submitting."))
		api = github.rest(client.API_VERSION).pulls
		result = user_send(True, partial(api.create_review, *args, data=payload))
	# The write succeeded even if GitHub adds fields our pinned schema doesn't know.
	return {"url": result.json().get("html_url") or pr.html_url}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def reply_to_thread(task: str, number: int, reviewer_id: str, comment_id: int, body: str) -> dict:
	"""Reply to a review thread now, as this user, outside any review (as github.com's
	"Reply" box does). GitHub threads replies under the thread's first comment only."""
	doc = task_doc(task, "write")
	doc.check_permission("read")
	if not isinstance(body, str) or not body.strip():
		frappe.throw(_("Enter a reply."))
	if len(body) > 65536:
		frappe.throw(_("The reply is too long."))
	comment_id = int(comment_id)
	with github_errors(
		"GitHub review reply could not be posted",
		doc.name,
		_("Envision couldn't confirm your reply. Check the pull request on GitHub before replying again."),
	):
		github, args, pr, current_id = open_pull(doc, number)
		if current_id != reviewer_id:
			frappe.throw(_("Your GitHub account changed. Reopen the review."), frappe.PermissionError)
		if pr.locked:
			frappe.throw(_("This conversation is locked on GitHub."))
		api = github.rest(client.API_VERSION).pulls
		# The comment must start a thread on this pull request, not be a reply or
		# belong to another one: GitHub answers a reply-to-a-reply with a 404.
		# Outdated comments have null lines, which githubkit's model refuses: read our own.
		root = thread_root(user_send(False, partial(api.get_review_comment, args[0], args[1], comment_id)))
		if root.in_reply_to_id or not root.pull_request_url.endswith(f"/pulls/{args[2]}"):
			frappe.throw(_("Reply to the first comment of a thread on this pull request."))
		result = user_send(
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
