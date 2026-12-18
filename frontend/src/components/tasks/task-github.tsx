import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  ExternalLinkIcon,
  GitMergeIcon,
  GitPullRequestClosedIcon,
  GitPullRequestDraftIcon,
  GitPullRequestIcon,
  Loader2Icon,
  RefreshCwIcon,
  Trash2Icon,
  UnlinkIcon,
} from "lucide-react"

import { StatusBadge } from "@/components/app-ui/status-badge"
import {
  GitHubTime,
  NextRetry,
  RepositoryLink,
} from "@/components/github/github-parts"
import { RailGroup } from "@/components/record-detail"
import { GitHubAccount } from "@/components/github/github-account"
import { Button } from "@/components/ui/button"
import { useServerAction } from "@/hooks/use-server-action"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useInvalidate } from "@/lib/frappe-query"
import {
  LINK_STATE_LABELS,
  isActiveLink,
  taskGitHubKey,
  useGitHubAccount,
  useTaskGitHub,
  useTaskPullProgressRealtime,
  type LinkState,
  type TaskGitHub,
  type TaskLink,
  type TaskPull,
  type TaskRetry,
} from "@/lib/github"
import { projectTasksKey, taskActivityKey, taskKey } from "@/lib/tasks"
import { cn } from "@/lib/utils"

// The Task page's GitHub block, in the rail above the Activity: where the
// Task is on GitHub, how its sync is doing, what failed and when it retries,
// and the actions the server allows this user (`actions`). Sync runs on the
// server; every action here asks it and shows what it answers.

const STATE_ICONS: Record<LinkState, React.ReactNode> = {
  not_synced: <ClockIcon />,
  synced: <CheckIcon className="text-success" />,
  to_be_updated: <ClockIcon />,
  cron_sync: <CircleAlertIcon className="text-destructive" />,
  to_be_deleted: <Trash2Icon />,
  unlinked: <UnlinkIcon />,
}

const INELIGIBLE_TEXT = {
  milestone: "Milestones don't sync with GitHub.",
  template: "Templates don't sync with GitHub.",
  cancelled: "Cancelled tasks don't publish to GitHub.",
  no_project: "Only tasks in a project sync with GitHub.",
} as const

const RETRY_DIRECTION: Record<TaskRetry["direction"], string> = {
  outbound: "To GitHub",
  inbound: "From GitHub",
}

export function TaskGitHubPanel({
  task,
  project,
}: {
  task: string
  /** The Project's name (its id). */
  project: string
}) {
  const queryClient = useQueryClient()
  const revalidate = useInvalidate()
  const { data, error, isLoading, refetch } = useTaskGitHub(task)
  const view = data?.message
  const refreshGitHub = React.useCallback(
    () => revalidate(taskGitHubKey(task)),
    [revalidate, task]
  )
  useTaskPullProgressRealtime(task, refreshGitHub)

  const retry = useServerAction<{ message: TaskGitHub }>(
    "setu.api.github.retry_task_sync"
  )

  // A sync that changed the Task from GitHub shows on the rest of the page too.
  const lastSynced = view?.link?.last_synced_at ?? null
  const seen = React.useRef<string | null | undefined>(undefined)
  React.useEffect(() => {
    if (!view) return
    const previous = seen.current
    seen.current = lastSynced
    if (previous === undefined || previous === lastSynced) return
    void revalidate(taskKey(task))
    void revalidate(taskActivityKey(task))
    void revalidate(projectTasksKey(project))
  }, [view, lastSynced, revalidate, task, project])

  /** One retry at a time, its refusal shown below. */
  function retryNow() {
    void retry.run(
      { task },
      {
        onSuccess: (response) => {
          queryClient.setQueryData(taskGitHubKey(task), response)
          void revalidate(taskActivityKey(task))
        },
        // A refusal usually means the state moved on: show the current one.
        onError: () => void refetch(),
      }
    )
  }

  if (isLoading && !view) return null
  if (error && !view) {
    return (
      <RailGroup className="gap-2">
        <h2 className="text-compact text-muted-foreground">GitHub</h2>
        <p role="alert" className="text-sm text-destructive">
          {frappeErrorMessage(error)}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => void refetch()}
        >
          Try again
        </Button>
      </RailGroup>
    )
  }
  if (!view) return null

  const { link, route, actions } = view
  // Untagged, unlinked Tasks in a Project without sync have nothing to show.
  if (!link && !view.tagged && !route.sync_enabled) return null

  return (
    <RailGroup className="gap-2.5">
      <h2 className="text-compact text-muted-foreground">GitHub</h2>

      {link ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge className="[&_svg]:size-3">
              {STATE_ICONS[link.state]}
              {LINK_STATE_LABELS[link.state]}
            </StatusBadge>
            {link.issue_url && link.issue_number ? (
              <RepositoryLink
                fullName={`${link.repository_full_name ?? ""}#${link.issue_number}`}
                url={link.issue_url}
                fallback=""
                className="text-sm"
              />
            ) : (
              <span className="text-sm text-muted-foreground">
                {link.repository_full_name ?? "Not on GitHub yet"}
              </span>
            )}
          </div>
          {view.pulls.length ? (
            <PullRequests task={task} pulls={view.pulls} />
          ) : null}
          {link.message ? (
            <p className="text-sm leading-5 text-muted-foreground">
              {link.message}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Last synced{" "}
            {link.last_synced_at ? (
              <GitHubTime value={link.last_synced_at} />
            ) : (
              "never"
            )}
            {link.pending && !link.retries.length ? " · Syncing…" : ""}
          </p>
          {link.uncertain ? (
            <p className="text-sm leading-5">
              A request to create its Issue didn't get an answer. Envision looks
              for that Issue on GitHub before trying again, so it never creates
              two.
            </p>
          ) : null}
          {link.retries.map((job) => (
            <RetryStatus key={job.direction} job={job} link={link} />
          ))}
          {isActiveLink(link.state) ? (
            <p className="text-xs leading-4.5 text-muted-foreground">
              New subtasks publish too. Removing its{" "}
              {link.origin === "GitHub" ? "origin-github" : "github"} tag stops
              sync for it and its subtasks for good; the issue stays on GitHub.
            </p>
          ) : null}
        </div>
      ) : (
        <p
          className="text-sm leading-5 text-muted-foreground"
          aria-live="polite"
        >
          {unlinkedText(view)}
        </p>
      )}

      {retry.error ? (
        <p role="alert" className="text-sm leading-5 text-destructive">
          {retry.error}
        </p>
      ) : null}

      {actions.retry ? (
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={retry.loading}
            onClick={retryNow}
          >
            <RefreshCwIcon className={cn(retry.loading && "animate-spin")} />
            {retry.loading ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : null}
    </RailGroup>
  )
}

const PR_STATES = {
  open: { label: "Open", icon: GitPullRequestIcon, tone: "text-success" },
  draft: {
    label: "Draft",
    icon: GitPullRequestDraftIcon,
    tone: "text-muted-foreground",
  },
  closed: {
    label: "Closed",
    icon: GitPullRequestClosedIcon,
    tone: "text-destructive",
  },
  merged: { label: "Merged", icon: GitMergeIcon, tone: "text-info" },
}

const PullReview = React.lazy(async () => ({
  default: (await import("@/components/github/pull-review")).PullReview,
}))

function PullRequests({ task, pulls }: { task: string; pulls: TaskPull[] }) {
  const account = useGitHubAccount().data?.message
  return (
    <div className="flex flex-col gap-2 border-t pt-2.5">
      <h3 className="text-compact text-muted-foreground">
        {pulls.length === 1 ? "Pull request" : "Pull requests"}
      </h3>
      {pulls.map((pull) => {
        const { label, icon: Icon, tone } = PR_STATES[pull.state]
        return (
          <div key={pull.number} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <a
                href={pull.url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${label} pull request`}
                aria-label={`Open ${label.toLowerCase()} pull request #${pull.number} on GitHub`}
                className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline focus-visible:underline"
              >
                <Icon
                  aria-hidden="true"
                  className={cn("size-4 shrink-0", tone)}
                />
                #{pull.number}
                <ExternalLinkIcon
                  aria-hidden="true"
                  className="size-3 shrink-0 text-muted-foreground"
                />
              </a>
              {account?.connected ? (
                <React.Suspense fallback={null}>
                  <PullReview task={task} number={pull.number} url={pull.url} />
                </React.Suspense>
              ) : null}
            </div>
            {pull.checks ? (
              <span
                className={cn("inline-flex items-center gap-1 text-xs", {
                  "text-muted-foreground": pull.checks === "pending",
                  "text-success": pull.checks === "success",
                  "text-destructive": pull.checks === "failure",
                })}
              >
                {pull.checks === "pending" ? (
                  <Loader2Icon
                    aria-hidden="true"
                    className="size-3 shrink-0 animate-spin"
                  />
                ) : pull.checks === "success" ? (
                  <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
                ) : (
                  <CircleAlertIcon
                    aria-hidden="true"
                    className="size-3 shrink-0"
                  />
                )}
                {
                  {
                    success: "Checks passed",
                    failure: "Checks failed",
                    pending: "Checks running",
                  }[pull.checks]
                }
              </span>
            ) : null}
          </div>
        )
      })}
      {account?.available && !account.connected ? (
        <details className="text-compact">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Review code in Envision
          </summary>
          <GitHubAccount />
        </details>
      ) : null}
    </div>
  )
}

/** A Retry Job row: its latest failure, and when it is tried again. */
function RetryStatus({ job, link }: { job: TaskRetry; link: TaskLink }) {
  return (
    <div className="flex flex-col gap-0.5">
      {job.error ? (
        <p className="text-sm leading-5 text-destructive">{job.error}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {RETRY_DIRECTION[job.direction]}
        {job.attempts
          ? ` · Tried ${job.attempts} time${job.attempts === 1 ? "" : "s"}`
          : ""}
        {" · "}
        {job.running ? (
          "Retrying now"
        ) : link.pending ? (
          <NextRetry value={job.next_retry_at} />
        ) : (
          "Waiting for sync"
        )}
      </p>
    </div>
  )
}

/** A Task with no link: why it is not on GitHub, or what would publish it. */
function unlinkedText(view: TaskGitHub): string {
  if (!view.eligible && view.ineligible_reason) {
    return INELIGIBLE_TEXT[view.ineligible_reason]
  }
  if (view.tagged) {
    if (view.waiting_reason === "not_connected") {
      return "Tagged github. It publishes once this project is connected to a GitHub repository and a manager turns on sync."
    }
    if (view.waiting_reason === "sync_not_enabled") {
      return "Tagged github. It publishes once a manager turns on GitHub sync for this project and reviews the tagged tasks."
    }
    return view.waiting_message ?? "Tagged github; waiting to publish."
  }
  const repository = view.route.repository?.full_name
  return repository
    ? `Not on GitHub. Adding the github tag publishes it to ${repository}.`
    : "Not on GitHub. Adding the github tag publishes it."
}
