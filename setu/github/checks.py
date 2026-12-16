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


class Rollup(BaseModel):
	state: str


class Commit(BaseModel):
	statusCheckRollup: Rollup | None = None


class Repository(BaseModel):
	object: Commit | None


class Result(BaseModel):
	repository: Repository | None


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
	if not rollup:
		return None
	return {
		"ERROR": "failure",
		"FAILURE": "failure",
		"PENDING": "pending",
		"EXPECTED": "pending",
		"SUCCESS": "success",
	}.get(rollup.state)
