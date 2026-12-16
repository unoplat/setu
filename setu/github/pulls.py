"""An opt-in projection of GitHub's closing links. Never infer a link from text.

PR events identify affected Issues (including ones the PR used to close); CI
notifications identify a head. For both, read the canonical Issue side again,
just as for a backfill. No Task writes or GitHub calls on the Task read path.
"""

from typing import Literal

import frappe
from frappe import _
from frappe.utils import add_to_date, now_datetime
from pydantic import BaseModel, Field, PositiveInt, TypeAdapter, ValidationError

from setu.github import checks, client, issues, link_state, projects, store

BATCH_SIZE = 25
ISSUE_FIELDS = ["name", "issue_node_id", "issue_number", "pull_progress", "pull_synced_at"]

# GitHub includes manually linked PRs by default. Neither query requests a
# title, description, user, diff or review. Compare immutable repository IDs,
# not repository names, fork names or bare Issue numbers.
CLOSING_ISSUES = """
query ClosingIssues($id: ID!, $after: String) {
  node(id: $id) {
    ... on PullRequest {
      number repository { databaseId }
      issues: closingIssuesReferences(first: 100, after: $after) {
        nodes { number repository { databaseId } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}
"""
ISSUE_PULLS = """
query IssuePulls($ids: [ID!]!, $after: String) {
  nodes(ids: $ids) {
    ... on Issue {
      number repository { databaseId }
      pulls: closedByPullRequestsReferences(first: 100, after: $after, includeClosedPrs: true) {
        nodes { number repository { databaseId } state isDraft headRefOid }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}
"""


class Repository(BaseModel):
	databaseId: PositiveInt


class Reference(BaseModel):
	number: PositiveInt
	repository: Repository


class PageInfo(BaseModel):
	hasNextPage: bool
	endCursor: str | None

	def next_cursor(self) -> str | None:
		if self.hasNextPage and not self.endCursor:
			raise client.GitHubError(client.INVALID)
		return self.endCursor if self.hasNextPage else None


class Page[T](BaseModel):
	nodes: list[T]
	pageInfo: PageInfo


class ClosingPull(Reference):
	issues: Page[Reference]


class ClosingReply(BaseModel):
	node: ClosingPull


class Pull(Reference):
	state: Literal["OPEN", "CLOSED", "MERGED"]
	isDraft: bool
	headRefOid: str = Field(pattern="^[0-9a-f]{40}$")


class Issue(Reference):
	pulls: Page[Pull]


class IssueReply(BaseModel):
	nodes: list[Issue | None]


class Progress(BaseModel):
	state: Literal["open", "draft", "closed", "merged"]
	sha: str = Field(pattern="^[0-9a-f]{40}$")
	checks: Literal["success", "failure", "pending"] | None


SNAPSHOT = TypeAdapter(dict[PositiveInt, Progress])


def _snapshot(raw: str | None) -> dict[int, Progress]:
	try:
		return SNAPSHOT.validate_json(raw) if raw else {}
	except ValidationError:
		return {}


def _shared(route: dict | None, installation_id: str | None = None) -> bool:
	if not route or not route["share_pr_progress"] or projects.sync_blocker(route):
		return False
	row = route["repository_row"]
	return bool(
		row
		and issues.FULL_NAME.fullmatch(row.full_name or "")
		and (installation_id is None or str(row.installation) == installation_id)
	)


def _active(route: dict) -> dict:
	return {
		"project": route["project"],
		"repository_id": route["repository"],
		"task": ["is", "set"],
		"sync_state": ["not in", list(link_state.MARKS)],
		"repository_provider_issue_id": ["is", "set"],
		"issue_number": [">", 0],
		"issue_node_id": ["is", "set"],
	}


def _visible(task, route: dict | None) -> tuple[str, dict[int, Progress]]:
	"""The caller loads a read-checked Task. Never combine it with another project's route."""
	if not route or task.project != route["project"] or not _shared(route):
		return "", {}
	raw = frappe.db.get_value(store.ISSUE_SYNC, {**_active(route), "task": task.name}, "pull_progress")
	return route["repository_row"].full_name, _snapshot(raw)


def for_task(task, route: dict) -> list[dict]:
	full_name, progress = _visible(task, route)
	return [
		{
			"number": number,
			"url": f"https://github.com/{full_name}/pull/{number}",
			"state": pull.state,
			"checks": pull.checks,
		}
		for number, pull in sorted(progress.items())
	]


def resolve(task, number: int) -> tuple[str, str]:
	"""Resolve an already permission-checked Task; the client chooses only a linked PR number."""
	route = projects.route_for(project=task.project)
	full_name, progress = _visible(task, route)
	if not route or not isinstance(number, int) or isinstance(number, bool) or number not in progress:
		frappe.throw(_("This pull request is unavailable for this task."), frappe.PermissionError)
	return full_name, route["repository"]


def accepts_event(repository: str, installation_id: str) -> bool:
	return _shared(projects.route_for(repository=repository), installation_id)


def _targets(row, pull_id: str) -> dict:
	"""Match former links as well, so removing the last closing keyword unlinks."""
	cursor = None
	numbers = set()
	while True:
		pull = client.installation_query(
			row.installation, CLOSING_ISSUES, {"id": pull_id, "after": cursor}, ClosingReply
		).node
		if str(pull.repository.databaseId) != row.name:
			return {}
		numbers.update(i.number for i in pull.issues.nodes if i.repository == pull.repository)
		cursor = pull.issues.pageInfo.next_cursor()
		if not cursor:
			break
	targets = {"pull_progress": ["like", f'%"{pull.number}":%']}
	if numbers:
		targets["issue_number"] = ["in", list(numbers)]
	return targets


def refresh(repository: str, installation_id: str, pull_id: str | None, sha: str | None) -> None:
	"""Signed event job. Recheck the route in case it changed while queued."""
	route = projects.route_for(repository=repository)
	if not route or not _shared(route, installation_id) or not (pull_id or sha):
		return
	row = route["repository_row"]
	targets = _targets(row, pull_id) if pull_id else {"pull_progress": ["like", f"%{sha}%"]}
	if targets:
		_sync(route, targets)


def reconcile() -> None:
	"""Pick up later imports/publications, missed deliveries and manual links
	that produce no webhook. Only one due batch per project per scheduler tick."""
	for row in frappe.get_all(
		projects.PROJECT_ROUTE,
		filters={"share_pr_progress": 1, "sync_enabled": 1},
		fields=["name", "project"],
	):
		frappe.enqueue(
			"setu.github.pulls.backfill",
			queue="long",
			project=row.project,
			scan=True,
			job_id=f"github-pulls-{row.name}",
			deduplicate=True,
		)


def backfill(project: str, *, scan: bool = False) -> None:
	"""Enabling sharing reconciles every published Issue, one batch per job."""
	route = projects.route_for(project=project)
	if not route or not _shared(route):
		return
	if scan:
		cutoff = add_to_date(now_datetime(), hours=-2)
		_sync(route, [["pull_synced_at", "is", "not set"], ["pull_synced_at", "<", cutoff]], scan=True)
	else:
		_sync(route, {})


def _sync(route: dict, targets: dict | list, *, after: str | None = None, scan: bool = False) -> None:
	filters = _active(route)
	if after:
		filters["name"] = [">", after]
	links = frappe.get_all(
		store.ISSUE_SYNC,
		filters=filters,
		or_filters=targets,
		fields=ISSUE_FIELDS,
		order_by="pull_synced_at asc, name asc" if scan else "name asc",
		limit_page_length=BATCH_SIZE,
	)
	if not links:
		return
	row = route["repository_row"]
	results = _query(row, [link.issue_node_id for link in links])
	summaries = {}
	updates = []
	for link, issue in zip(links, results, strict=True):
		if not issue or str(issue.repository.databaseId) != row.name or issue.number != link.issue_number:
			# Never project a transferred Issue onto the previous repository.
			updates.append((link, {}))
			continue
		# A merged PR is history even if GitHub stops reporting its closing link.
		old = _snapshot(link.pull_progress)
		progress = {n: p for n, p in old.items() if p.state == "merged"}
		for pull in _pulls(row, link.issue_node_id, issue):
			if pull.repository != issue.repository:
				continue
			sha = pull.headRefOid
			previous = old.get(pull.number)
			if (
				scan
				and previous
				and previous.state == "merged"
				and previous.sha == sha
				and previous.checks in ("success", "failure")
			):
				continue
			if sha not in summaries:
				try:
					summaries[sha] = checks.summary(row.installation, row.full_name, sha)
				except client.GitHubError:
					# In particular a previous head's green result must never survive a push.
					summaries[sha] = None
			state = "draft" if pull.state == "OPEN" and pull.isDraft else pull.state.lower()
			progress[pull.number] = Progress(state=state, sha=sha, checks=summaries[sha])
		updates.append((link, progress))
	# Never hold Issue locks during network requests. Acquire in the same order
	# as Issue sync and recheck the row identity after the round trip.
	for link, progress in sorted(updates, key=lambda pair: pair[0].name):
		_save(route, link, progress)
	if not scan and len(links) == BATCH_SIZE:
		frappe.enqueue(
			"setu.github.pulls.continue_sync",
			queue="long",
			enqueue_after_commit=True,
			project=route["project"],
			repository=route["repository"],
			targets=targets,
			after=links[-1].name,
		)


def continue_sync(project: str, repository: str, targets: dict, after: str) -> None:
	route = projects.route_for(project=project)
	if route and _shared(route) and route["repository"] == repository:
		_sync(route, targets, after=after)


def _query(row, ids: list[str], cursor: str | None = None) -> list[Issue | None]:
	return client.installation_query(
		row.installation, ISSUE_PULLS, {"ids": ids, "after": cursor}, IssueReply
	).nodes


def _pulls(row, node_id: str, issue: Issue):
	while True:
		yield from issue.pulls.nodes
		cursor = issue.pulls.pageInfo.next_cursor()
		if not cursor:
			return
		(page,) = _query(row, [node_id], cursor)
		if not page or page.repository != issue.repository or page.number != issue.number:
			raise client.GitHubError(client.INVALID)
		issue = page


def _save(route: dict, link, progress: dict[int, Progress]) -> None:
	current = frappe.db.get_value(
		store.ISSUE_SYNC,
		{**_active(route), "name": link.name, "issue_node_id": link.issue_node_id},
		ISSUE_FIELDS,
		as_dict=True,
		for_update=True,
	)
	if not current:
		return
	if current.pull_progress != link.pull_progress:
		if _snapshot(current.pull_progress) == progress:
			return
		# A concurrent refresh committed. Don't replace it with a potentially
		# older observation; have the next scan fetch the current state again.
		frappe.db.set_value(store.ISSUE_SYNC, link.name, "pull_synced_at", None, update_modified=False)
		return
	frappe.db.set_value(
		store.ISSUE_SYNC,
		link.name,
		{
			"pull_progress": SNAPSHOT.dump_json(progress).decode() if progress else None,
			"pull_synced_at": now_datetime(),
		},
		update_modified=False,
	)
