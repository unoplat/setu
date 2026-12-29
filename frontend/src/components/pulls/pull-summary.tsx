import * as React from "react"
import { Link } from "@tanstack/react-router"
import {
  CheckIcon,
  CircleSlashIcon,
  ExternalLinkIcon,
  Loader2Icon,
  XIcon,
} from "lucide-react"

import { CommentBody } from "@/components/comment-body"
import { RailGroup } from "@/components/record-detail"
import { RelativeTime } from "@/components/relative-time"
import { TaskStatusBadge } from "@/components/tasks/task-status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { CheckRun, PullDetail, PullReviewer } from "@/lib/pulls"
import { boardColumnOf } from "@/lib/tasks"
import { cn } from "@/lib/utils"
import { CountedHeading, LoginAvatar } from "./pull-parts"

/**
 * The Summary tab (Paper: PR · 10 and 14b). On narrower screens the rail comes
 * between the description and the checks, so the page is one column there.
 */
export function PullSummary({
  project,
  pull,
}: {
  project: string
  pull: PullDetail
}) {
  const comments = pull.timeline.filter((event) => event.kind === "comment")
  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto max-lg:flex-col max-lg:gap-8 max-lg:px-4 max-lg:py-6 md:max-lg:px-10 lg:overflow-hidden">
      <div className="min-w-0 max-lg:contents lg:flex-1 lg:overflow-y-auto lg:px-14 lg:py-8">
        <div className="mx-auto flex w-full max-w-190 flex-col gap-9 max-lg:contents">
          <section className="flex flex-col gap-2">
            <CountedHeading>Description</CountedHeading>
            {pull.body ? (
              <CommentBody content={pull.body} flavour="github" />
            ) : (
              <p className="text-muted-foreground">No description.</p>
            )}
          </section>
          <Checks pull={pull} />
          {comments.length ? (
            <section className="flex flex-col gap-4 max-lg:order-2">
              <CountedHeading count={comments.length}>Comments</CountedHeading>
              {comments.map((comment) => (
                <article key={comment.id} className="flex min-w-0 gap-3">
                  <LoginAvatar login={comment.actor} className="size-7" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-compact font-semibold">
                      {comment.actor}
                      <span className="text-xs font-normal text-muted-foreground">
                        <RelativeTime value={comment.at} />
                      </span>
                    </p>
                    <CommentBody content={comment.body} flavour="github" />
                  </div>
                </article>
              ))}
            </section>
          ) : null}
        </div>
      </div>
      <aside
        aria-label="Reviewers, labels and linked tasks"
        className="flex shrink-0 flex-col gap-5 max-lg:order-1 lg:w-85 lg:overflow-y-auto lg:border-s lg:px-6 lg:py-8"
      >
        <Rail project={project} pull={pull} />
      </aside>
    </div>
  )
}

const REVIEWER_STATES: Record<
  PullReviewer["state"],
  { label: string; tone: string }
> = {
  requested: { label: "Waiting", tone: "text-muted-foreground" },
  approved: { label: "Approved", tone: "text-success" },
  changes_requested: { label: "Changes requested", tone: "text-destructive" },
  commented: { label: "Commented", tone: "text-muted-foreground" },
  dismissed: { label: "Dismissed", tone: "text-muted-foreground" },
}

function Rail({ project, pull }: { project: string; pull: PullDetail }) {
  const none = <p className="text-compact text-muted-foreground">None</p>
  return (
    <>
      <RailGroup label="Reviewers" className="gap-1">
        {pull.reviewers.length
          ? pull.reviewers.map(({ name, state }) => (
              <div key={name} className="flex min-h-8 items-center gap-2">
                <LoginAvatar login={name} />
                <span className="truncate">{name}</span>
                <span
                  className={cn(
                    "ms-auto shrink-0 text-compact font-medium",
                    REVIEWER_STATES[state].tone
                  )}
                >
                  {state === "requested" && name === pull.viewer
                    ? "Waiting for you"
                    : REVIEWER_STATES[state].label}
                </span>
              </div>
            ))
          : none}
      </RailGroup>
      <RailGroup label="Labels">
        {pull.labels.length ? (
          <div className="flex flex-wrap gap-1.5">
            {pull.labels.map((label) => (
              <Badge key={label} variant="secondary" className="max-w-full">
                <span className="truncate">{label}</span>
              </Badge>
            ))}
          </div>
        ) : (
          none
        )}
      </RailGroup>
      {pull.linked_tasks.length ? (
        <RailGroup
          label={
            pull.linked_tasks.length === 1 ? "Linked task" : "Linked tasks"
          }
        >
          {pull.linked_tasks.map((task) => {
            const column = boardColumnOf(task.status)
            return (
              <div
                key={task.name}
                className="flex flex-col gap-1.5 not-last:pb-4"
              >
                <Link
                  to="/projects/$name/tasks/$task"
                  params={{ name: project, task: task.name }}
                  className="font-medium wrap-anywhere underline-offset-4 hover:underline"
                >
                  {task.subject}
                </Link>
                <span className="flex items-center gap-2">
                  {column ? <TaskStatusBadge column={column} /> : null}
                  <span className="font-mono text-xs text-muted-foreground">
                    {task.name}
                  </span>
                </span>
              </div>
            )
          })}
        </RailGroup>
      ) : null}
    </>
  )
}

/** What needs attention comes first. */
const CHECK_STATES = {
  failure: { label: "Failed", icon: XIcon, tone: "text-destructive" },
  pending: {
    label: "Running",
    icon: Loader2Icon,
    tone: "text-muted-foreground animate-spin",
  },
  success: { label: "Passed", icon: CheckIcon, tone: "text-success" },
  skipped: {
    label: "Skipped",
    icon: CircleSlashIcon,
    tone: "text-muted-foreground",
  },
} as const

const CHECK_ORDER = Object.keys(CHECK_STATES) as CheckRun["state"][]
const SHOWN_CHECKS = 8

function Checks({ pull }: { pull: PullDetail }) {
  const [all, setAll] = React.useState(false)
  const runs = pull.check_runs.toSorted(
    (a, b) => CHECK_ORDER.indexOf(a.state) - CHECK_ORDER.indexOf(b.state)
  )
  const counts = CHECK_ORDER.map((state) => ({
    state,
    count: runs.filter((run) => run.state === state).length,
  }))
    .filter(({ count }) => count > 0)
    .map(
      ({ state, count }) =>
        `${count} ${CHECK_STATES[state].label.toLowerCase()}`
    )
    .join(", ")
  return (
    <section className="flex flex-col gap-3 max-lg:order-2">
      <CountedHeading count={counts}>Checks</CountedHeading>
      {runs.length ? (
        <ul className="divide-y border-y">
          {(all ? runs : runs.slice(0, SHOWN_CHECKS)).map((run, index) => (
            <CheckRow key={`${run.name}:${index}`} run={run} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">
          {pull.checks_available
            ? "No checks have run."
            : "GitHub didn’t share the checks. The GitHub App may need permission to read them."}
        </p>
      )}
      {!all && runs.length > SHOWN_CHECKS ? (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => setAll(true)}
        >
          Show all {runs.length} checks
        </Button>
      ) : null}
    </section>
  )
}

function CheckRow({ run }: { run: CheckRun }) {
  const { label, icon: Icon, tone } = CHECK_STATES[run.state]
  return (
    <li className="flex min-h-10 items-center gap-2.5 py-2">
      <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", tone)} />
      <span className="min-w-0 wrap-anywhere">{run.name}</span>
      <span className="ms-auto shrink-0 text-compact text-muted-foreground">
        {label}
      </span>
      {run.url ? (
        <a
          href={run.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${run.name}`}
          className="text-muted-foreground hover:text-foreground"
        >
          <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
        </a>
      ) : null}
    </li>
  )
}
