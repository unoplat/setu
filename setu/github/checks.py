"""Read GitHub's combined Checks / commit-status verdict for one exact PR head."""

from pydantic import BaseModel

from setu.github import client

# GitHub Actions jobs publish check runs. Using GitHub's own rollup avoids paging
# runs, counting superseded attempts or copying workflow names and logs to Tasks.
ROLLUP = """
query Checks($owner: String!, $repo: String!, $head: GitObjectID!) {
  repository(owner: $owner, name: $repo) {
    object(oid: $head) {
      ... on Commit { statusCheckRollup { state } }
    }
  }
}
"""

# While a workflow run is newly requested/queued or waiting before its check runs
# attach to statusCheckRollup, the rollup can be null (or report only already-finished
# suites). Read only suite status and counts, never workflow names or logs.
ACTIVE_SUITES = """
query ActiveCheckSuites($owner: String!, $repo: String!, $head: GitObjectID!) {
  repository(owner: $owner, name: $repo) {
    object(oid: $head) {
      ... on Commit {
        checkSuites(first: 20) {
          nodes {
            status
            checkRuns { totalCount }
            workflowRun { id }
          }
        }
      }
    }
  }
}
"""

# GitHub's rollup states, as the verdict Envision shows.
VERDICTS = {
	"ERROR": "failure",
	"FAILURE": "failure",
	"PENDING": "pending",
	"EXPECTED": "pending",
	"SUCCESS": "success",
}

ACTIVE_SUITE_STATUSES = frozenset({"REQUESTED", "QUEUED", "IN_PROGRESS", "WAITING", "PENDING"})


class Rollup(BaseModel):
	state: str


class Commit(BaseModel):
	statusCheckRollup: Rollup | None = None


class Repository(BaseModel):
	object: Commit | None


class Result(BaseModel):
	repository: Repository | None


class CheckRunCount(BaseModel):
	totalCount: int = 0


class WorkflowRunRef(BaseModel):
	id: str


class CheckSuite(BaseModel):
	status: str
	checkRuns: CheckRunCount | None = None
	workflowRun: WorkflowRunRef | None = None


class CheckSuiteConnection(BaseModel):
	nodes: list[CheckSuite | None] | None = None


class SuitesCommit(BaseModel):
	checkSuites: CheckSuiteConnection | None = None


class SuitesRepository(BaseModel):
	object: SuitesCommit | None = None


class SuitesResult(BaseModel):
	repository: SuitesRepository | None = None


def _has_active_suites(installation_id: str, owner: str, repo: str, sha: str) -> bool:
	try:
		result = client.installation_query(
			installation_id, ACTIVE_SUITES, {"owner": owner, "repo": repo, "head": sha}, SuitesResult
		)
	except client.GitHubError as exc:
		if exc.status in (403, 404) and not exc.rate_limited:
			return False
		raise
	commit = result.repository.object if result.repository else None
	nodes = commit.checkSuites.nodes if commit and commit.checkSuites and commit.checkSuites.nodes else []
	return any(
		suite
		and suite.status in ACTIVE_SUITE_STATUSES
		and (
			suite.workflowRun is not None or (suite.checkRuns is not None and suite.checkRuns.totalCount > 0)
		)
		for suite in nodes
	)


def summary(installation_id: str, full_name: str, sha: str) -> str | None:
	"""No checks or missing grants are not a passing build. Never reuse a previous head."""
	owner, repo = full_name.split("/", 1)
	try:
		result = client.installation_query(
			installation_id, ROLLUP, {"owner": owner, "repo": repo, "head": sha}, Result
		)
	except client.GitHubError as exc:
		if exc.status in (403, 404) and not exc.rate_limited:
			return None
		raise
	commit = result.repository.object if result.repository else None
	rollup = commit.statusCheckRollup if commit else None
	verdict = VERDICTS.get(rollup.state) if rollup else None
	if verdict in ("failure", "pending"):
		return verdict
	try:
		if _has_active_suites(installation_id, owner, repo, sha):
			return "pending"
	except client.GitHubError:
		if verdict is not None:
			return verdict
		raise
	return verdict
