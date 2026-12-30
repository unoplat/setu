"""What the project's pull request pages show, read from GitHub live as the viewer.

Nothing here is stored. The checks and review requests may be withheld from the viewer
or the App: GitHub then sends null for them, and the page says the checks are unavailable.
"""

from html import escape
from typing import Literal

from pydantic import BaseModel, Field

from setu.github import checks, convert
from setu.github.viewer import Repository, Viewer, require_same_repository

PAGE_SIZE = 50
CHECKS_FIELD = "statusCheckRollup"
OPTIONAL_FIELDS = frozenset({CHECKS_FIELD, "requestedReviewer"})

OPEN_PULLS = """
query OpenPulls($owner: String!, $repo: String!, $first: Int!, $after: String) {
  viewer { login }
  repository(owner: $owner, name: $repo) {
    databaseId
    pullRequests(states: OPEN, first: $first, after: $after, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        number title isDraft createdAt updatedAt additions deletions
        baseRefName headRefName mergeable reviewDecision
        author { login }
        labels(first: 20) { nodes { name } }
        reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } ... on Team { name } } } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}
"""

# GraphQL refuses one response key with two types, so a review's nullable submittedAt
# keeps its own name beside the other events' ``at``.
PULL = """
query Pull($owner: String!, $repo: String!, $number: Int!) {
  viewer { login }
  repository(owner: $owner, name: $repo) {
    databaseId
    pullRequest(number: $number) {
      number title url state isDraft createdAt updatedAt additions deletions changedFiles
      baseRefName headRefName headRefOid mergeable reviewDecision body
      author { login }
      labels(first: 20) { nodes { name } }
      reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } ... on Team { name } } } }
      opinions: latestOpinionatedReviews(first: 50) { nodes { state author { login } } }
      reviews: latestReviews(first: 50) { nodes { state author { login } } }
      commits(last: 1) {
        totalCount
        nodes {
          commit {
            statusCheckRollup {
              state
              contexts(first: 100) {
                totalCount
                nodes {
                  ... on CheckRun { name status conclusion url: detailsUrl }
                  ... on StatusContext { name: context state url: targetUrl }
                }
              }
            }
          }
        }
      }
      timelineItems(last: 100, itemTypes: [
        PULL_REQUEST_COMMIT, ISSUE_COMMENT, PULL_REQUEST_REVIEW, REVIEW_REQUESTED_EVENT, READY_FOR_REVIEW_EVENT,
        CONVERT_TO_DRAFT_EVENT, HEAD_REF_FORCE_PUSHED_EVENT, MERGED_EVENT, CLOSED_EVENT, REOPENED_EVENT
      ]) {
        pageInfo { hasPreviousPage }
        nodes {
          kind: __typename
          ... on PullRequestCommit {
            id
            commit { abbreviatedOid messageHeadline committedDate author { name user { login } } }
          }
          ... on IssueComment { id actor: author { login } at: createdAt body }
          ... on PullRequestReview {
            id actor: author { login } submittedAt state body comments { totalCount }
          }
          ... on ReviewRequestedEvent {
            id actor { login } at: createdAt
            requestedReviewer { ... on User { login } ... on Team { name } }
          }
          ... on ReadyForReviewEvent { id actor { login } at: createdAt }
          ... on ConvertToDraftEvent { id actor { login } at: createdAt }
          ... on HeadRefForcePushedEvent { id actor { login } at: createdAt }
          ... on MergedEvent { id actor { login } at: createdAt }
          ... on ClosedEvent { id actor { login } at: createdAt }
          ... on ReopenedEvent { id actor { login } at: createdAt }
        }
      }
    }
  }
}
"""

EVENT_KINDS = {
	"PullRequestCommit": "commit",
	"IssueComment": "comment",
	"PullRequestReview": "review",
	"ReviewRequestedEvent": "review_requested",
	"ReadyForReviewEvent": "ready",
	"ConvertToDraftEvent": "draft",
	"HeadRefForcePushedEvent": "force_pushed",
	"MergedEvent": "merged",
	"ClosedEvent": "closed",
	"ReopenedEvent": "reopened",
}

# How a finished check run ended. Any conclusion not listed is a failure.
PASSED_CONCLUSIONS = frozenset({"SUCCESS"})
SKIPPED_CONCLUSIONS = frozenset({"NEUTRAL", "SKIPPED", "STALE"})


# GitHub's reply, as far as the queries above ask for it.


class Actor(BaseModel):
	login: str


class Named(BaseModel):
	name: str


class Nodes[T](BaseModel):
	nodes: list[T | None] | None = None

	def present(self) -> list[T]:
		return [node for node in self.nodes or [] if node is not None]


class Counted(BaseModel):
	totalCount: int


class Reviewer(BaseModel):
	"""A user (``login``), a team (``name``), or neither: a bot, or one the viewer may not see."""

	login: str | None = None
	name: str | None = None


class ReviewRequest(BaseModel):
	requestedReviewer: Reviewer | None = None


class Check(BaseModel):
	name: str = ""
	url: str | None = None
	status: str | None = None
	conclusion: str | None = None
	state: str | None = None

	def verdict(self) -> Literal["success", "failure", "pending", "skipped"]:
		if self.state:
			return checks.VERDICTS.get(self.state, "pending")
		if self.status != "COMPLETED":
			return "pending"
		if self.conclusion in PASSED_CONCLUSIONS:
			return "success"
		return "skipped" if self.conclusion in SKIPPED_CONCLUSIONS else "failure"


class Rollup(BaseModel):
	state: str
	contexts: Nodes[Check] = Field(default_factory=Nodes[Check])


class HeadCommit(BaseModel):
	statusCheckRollup: Rollup | None = None


class CommitNode(BaseModel):
	commit: HeadCommit


class Commits(Nodes[CommitNode]):
	totalCount: int = 0

	def rollup(self) -> Rollup | None:
		head = self.present()
		return head[-1].commit.statusCheckRollup if head else None


class PullFields(BaseModel):
	number: int
	title: str
	isDraft: bool
	createdAt: str
	updatedAt: str
	additions: int
	deletions: int
	baseRefName: str
	headRefName: str
	mergeable: str
	reviewDecision: str | None
	author: Actor | None
	labels: Nodes[Named] | None
	reviewRequests: Nodes[ReviewRequest] | None
	commits: Commits

	def requested(self) -> list[Reviewer]:
		requests = self.reviewRequests.present() if self.reviewRequests else []
		return [request.requestedReviewer for request in requests if request.requestedReviewer]

	def summary(self) -> dict:
		"""What a row and the page's header both show."""
		rollup = self.commits.rollup()
		return {
			"number": self.number,
			"title": self.title,
			"draft": self.isDraft,
			"author": login(self.author),
			"created_at": self.createdAt,
			"updated_at": self.updatedAt,
			"additions": self.additions,
			"deletions": self.deletions,
			"base": self.baseRefName,
			"head": self.headRefName,
			"labels": [label.name for label in self.labels.present()] if self.labels else [],
			# GitHub often answers UNKNOWN while it works the merge out: not a conflict.
			"conflicts": self.mergeable == "CONFLICTING",
			"review_decision": self.reviewDecision.lower() if self.reviewDecision else None,
			"requested_reviewers": [reviewer.login for reviewer in self.requested() if reviewer.login],
			"checks": checks.VERDICTS.get(rollup.state) if rollup else None,
		}


class PageInfo(BaseModel):
	hasNextPage: bool = False
	hasPreviousPage: bool = False
	endCursor: str | None = None


class PullPage(Nodes[PullFields]):
	totalCount: int
	pageInfo: PageInfo


class PullsRepository(BaseModel):
	databaseId: int
	pullRequests: PullPage


class PullsReply(BaseModel):
	viewer: Actor
	repository: PullsRepository


class Review(BaseModel):
	state: str
	author: Actor | None


class CommitAuthor(BaseModel):
	name: str | None = None
	user: Actor | None = None


class TimelineCommit(BaseModel):
	abbreviatedOid: str
	messageHeadline: str
	committedDate: str
	author: CommitAuthor | None = None


class Event(BaseModel):
	kind: str
	id: str
	at: str | None = None
	actor: Actor | None = None
	body: str = ""
	commit: TimelineCommit | None = None
	state: str | None = None
	submittedAt: str | None = None
	comments: Counted | None = None
	requestedReviewer: Reviewer | None = None

	def view(self) -> dict:
		event = {
			"id": self.id,
			"kind": EVENT_KINDS[self.kind],
			"actor": login(self.actor),
			"at": self.at or self.submittedAt,
			"body": html(self.body),
		}
		if self.commit:
			author = self.commit.author
			event["actor"] = (author and (author.user.login if author.user else author.name)) or "ghost"
			event["at"] = self.commit.committedDate
			event["commit"] = {"sha": self.commit.abbreviatedOid, "title": self.commit.messageHeadline}
		if self.kind == "PullRequestReview":
			event["review"] = (self.state or "").lower()
			event["comment_count"] = self.comments.totalCount if self.comments else 0
		if self.requestedReviewer:
			event["reviewer"] = self.requestedReviewer.login or self.requestedReviewer.name
		return event


class Timeline(Nodes[Event]):
	pageInfo: PageInfo


class PullDetail(PullFields):
	url: str
	state: Literal["OPEN", "CLOSED", "MERGED"]
	changedFiles: int
	headRefOid: str
	body: str
	opinions: Nodes[Review] | None
	reviews: Nodes[Review] | None
	timelineItems: Timeline

	def reviewers(self) -> list[dict]:
		"""Each reviewer once: waiting if asked (again), else their last verdict, else commented."""
		states: dict[str, str] = {}
		for reviews in (self.reviews, self.opinions):
			for review in reviews.present() if reviews else []:
				# Authors who answer in their own threads count as reviewers on GitHub.
				# Pending: the viewer's own, not sent yet.
				if review.author != self.author and review.state != "PENDING":
					states[login(review.author)] = review.state.lower()
		for reviewer in self.requested():
			if name := reviewer.login or reviewer.name:
				states[name] = "requested"
		return [{"name": name, "state": state} for name, state in states.items()]

	def events(self) -> list[dict]:
		# Pending: the viewer's own review, not sent yet.
		events = [
			event
			for event in self.timelineItems.present()
			if event.kind in EVENT_KINDS and event.state != "PENDING"
		]
		if self.state == "MERGED":
			# Merging also closes it, last of all; one line says both.
			closed = [event for event in events if event.kind == "ClosedEvent"]
			events = [event for event in events if event not in closed[-1:]]
		return [event.view() for event in events]

	def check_runs(self) -> list[dict]:
		rollup = self.commits.rollup()
		return [
			{"name": check.name, "url": https_url(check.url), "state": check.verdict()}
			for check in (rollup.contexts.present() if rollup else [])
		]


class PullRepository(BaseModel):
	databaseId: int
	pullRequest: PullDetail


class PullReply(BaseModel):
	viewer: Actor
	repository: PullRepository


def login(actor: Actor | None) -> str:
	"""GitHub shows a deleted account as "ghost"."""
	return actor.login if actor else "ghost"


def html(markdown: str) -> str:
	"""Sanitized HTML. GitHub's own rendering never reaches the browser."""
	try:
		return convert.readable_html(markdown)
	except RecursionError:
		# Anyone may nest tags too deep to parse. That must not hide the whole page.
		return f"<pre>{escape(markdown)}</pre>"


def https_url(url: str | None) -> str | None:
	"""A check's link is set by whoever reported it."""
	return url if url and url.startswith("https://") else None


def list_open(viewer: Viewer, repository: Repository, cursor: str | None) -> dict:
	reply, withheld = viewer.query(
		OPEN_PULLS,
		{"owner": repository.owner, "repo": repository.name, "first": PAGE_SIZE, "after": cursor},
		PullsReply,
		OPTIONAL_FIELDS,
	)
	require_same_repository(repository, reply.repository.databaseId)
	page = reply.repository.pullRequests
	return {
		"viewer": reply.viewer.login,
		"repository": repository.full_name,
		"total": page.totalCount,
		"next_cursor": page.pageInfo.endCursor if page.pageInfo.hasNextPage else None,
		"checks_available": CHECKS_FIELD not in withheld,
		"pulls": [pull.summary() for pull in page.present()],
	}


def get(viewer: Viewer, repository: Repository, number: int) -> dict:
	reply, withheld = viewer.query(
		PULL,
		{"owner": repository.owner, "repo": repository.name, "number": number},
		PullReply,
		OPTIONAL_FIELDS,
	)
	require_same_repository(repository, reply.repository.databaseId)
	pull = reply.repository.pullRequest
	return {
		**pull.summary(),
		"viewer": reply.viewer.login,
		"repository": repository.full_name,
		"url": pull.url,
		"state": "draft" if pull.state == "OPEN" and pull.isDraft else pull.state.lower(),
		"head_sha": pull.headRefOid,
		"body": html(pull.body),
		"changed_files": pull.changedFiles,
		"commit_count": pull.commits.totalCount,
		"reviewers": pull.reviewers(),
		"check_runs": pull.check_runs(),
		"checks_available": CHECKS_FIELD not in withheld,
		"timeline": pull.events(),
		"timeline_truncated": pull.timelineItems.pageInfo.hasPreviousPage,
	}
