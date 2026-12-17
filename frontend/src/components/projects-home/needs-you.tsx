import type * as React from "react"
import { Link } from "@tanstack/react-router"
import { differenceInCalendarDays, format, parseISO } from "date-fns"
import type { FrappeError } from "frappe-react-sdk"
import { CheckIcon } from "lucide-react"

import { ProjectGroup } from "@/components/app-ui/project-group"
import { REASON_STYLE } from "@/components/projects-home/needs-you-reason"
import { RelativeTime } from "@/components/relative-time"
import { Skeleton } from "@/components/ui/skeleton"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  type NeedsYouFilter,
  type NeedsYouGroups,
  type NeedsYouItem,
  type NeedsYouProject,
  type NeedsYouReason,
} from "@/lib/needs-you"
import { TASK_TYPE_CLASS, TASK_TYPE_ICON } from "@/lib/tasks"
import { cn } from "@/lib/utils"

const BugIcon = TASK_TYPE_ICON.Bug

/** A Project header's dots, in the chips' order. */
const SUMMARY_ORDER: readonly NeedsYouReason[] = [
  "overdue",
  "due-soon",
  "review",
  "blocked",
  "bug",
]

/**
 * "Needs you" (Paper: Envision-Erpnext, Home — Needs you): the rows of the
 * reason picked, grouped under a collapsible header for each Project, most
 * urgent Project first. The page scrolls; each group folds. With nothing at
 * all, a calm "all caught up".
 */
export function NeedsYouList({
  groups,
  isLoading,
  error,
  reason,
}: {
  groups: NeedsYouGroups
  isLoading: boolean
  error: FrappeError | null
  /** The reason chip picked; with none of its rows, a quiet line says so. */
  reason: NeedsYouFilter
}) {
  if (isLoading) return <NeedsYouSkeleton />
  if (error) {
    return (
      <p role="alert" className="text-compact text-destructive">
        Couldn&apos;t load what needs you: {frappeErrorMessage(error)}
      </p>
    )
  }
  if (groups.total === 0 && reason !== "all") {
    return (
      <p className="py-4 text-compact text-muted-foreground">
        {reason === "bugs"
          ? "No open bugs right now."
          : `No ${REASON_STYLE[reason].label.toLowerCase()} tasks right now.`}
      </p>
    )
  }
  if (groups.total === 0) {
    return (
      <div className="flex items-center gap-3.5 rounded-xl border border-dashed border-input px-4 py-4.5">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success/12 text-success"
        >
          <CheckIcon className="size-5" />
        </span>
        <div className="flex min-w-0 grow basis-0 flex-col gap-0.5">
          <p className="text-subtitle font-medium text-foreground">
            You&apos;re all caught up
          </p>
          <p className="text-compact text-muted-foreground">
            Nothing overdue, due soon, waiting on your review, blocked or an
            open bug. New items show up here first.
          </p>
        </div>
      </div>
    )
  }
  // The page scrolls, not the list: a nested scroll box clipped the first
  // Project's header and left blank space under a short list.
  return (
    <div className="flex flex-col gap-3">
      {groups.projects.map((group) => (
        <ProjectGroup
          key={group.project}
          list="needs-you"
          project={group.project}
          title={group.title}
          count={group.items.length}
          summary={<ReasonSummary counts={group.counts} />}
        >
          <ul>
            {group.items.map((item) => (
              <NeedsYouRow key={item.name} item={item} />
            ))}
          </ul>
        </ProjectGroup>
      ))}
    </div>
  )
}

/** "● 2 ● 1": each reason's count in its colour, zero left out. */
function ReasonSummary({ counts }: { counts: NeedsYouProject["counts"] }) {
  return SUMMARY_ORDER.filter((reason) => counts[reason] > 0).map((reason) => (
    <span
      key={reason}
      className="flex items-center gap-1 tabular-nums"
      title={REASON_STYLE[reason].label}
    >
      <ReasonDot reason={reason} />
      {counts[reason]}
      <span className="sr-only"> {REASON_STYLE[reason].label}</span>
    </span>
  ))
}

export function ReasonDot({
  reason,
  className,
}: {
  reason: NeedsYouReason
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-2 shrink-0 rounded-full bg-current",
        REASON_STYLE[reason].text,
        className
      )}
    />
  )
}

function NeedsYouRow({ item }: { item: NeedsYouItem }) {
  return (
    <li>
      <Link
        to="/projects/$name/tasks/$task"
        params={{ name: item.project, task: item.name }}
        className="flex min-h-13 items-start justify-between gap-4 border-b py-2.5 ps-1 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-md:gap-3 max-md:py-3"
      >
        <span className="flex min-w-0 grow basis-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-foreground max-md:text-subtitle">
            {item.type === "Bug" && item.reason !== "bug" ? (
              <BugIcon
                aria-label="Bug"
                className={cn(
                  "me-1.5 inline size-3.5 align-text-bottom",
                  TASK_TYPE_CLASS.Bug
                )}
              />
            ) : null}
            {item.title}
          </span>
          <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground max-md:text-compact">
            <span className="shrink-0 font-mono">{item.name}</span>
            {item.context ? (
              <span className="truncate">· {item.context}</span>
            ) : null}
          </span>
        </span>
        <ReasonLabel item={item} />
      </Link>
    </li>
  )
}

/** The reason's icon and label, in its colour, with its detail under it. */
function ReasonLabel({ item }: { item: NeedsYouItem }) {
  const style = REASON_STYLE[item.reason]
  const Icon = style.icon
  let label: React.ReactNode = style.label
  let detail: React.ReactNode = null
  if (item.reason === "overdue") {
    label = lateText(item.due)
  } else if (item.reason === "due-soon") {
    label = dueText(item.due)
  } else if (item.reason === "blocked" && item.since) {
    const days = differenceInCalendarDays(new Date(), new Date(item.since))
    detail =
      days < 1 ? "since today" : `for ${days} ${days === 1 ? "day" : "days"}`
  } else if (item.reason === "review" && item.requestedBy && item.requestedAt) {
    detail = (
      <>
        {item.requestedBy.split(" ")[0]} ·{" "}
        <RelativeTime value={item.requestedAt} />
      </>
    )
  }
  return (
    <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
      <span
        className={cn(
          "flex items-center gap-1.5 text-xs font-medium whitespace-nowrap",
          style.text
        )}
      >
        <Icon aria-hidden="true" className="size-3.5" />
        {label}
      </span>
      {detail ? (
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {detail}
        </span>
      ) : null}
    </span>
  )
}

/** "30 days late", "1 day late"; "Late" without a due date. */
function lateText(due: string | null): string {
  if (!due) return "Late"
  const days = -differenceInCalendarDays(parseISO(due), new Date())
  if (days <= 0) return "Late"
  return `${days} ${days === 1 ? "day" : "days"} late`
}

/** "Due today", "Due tomorrow", "Due Thu, Dec 10". */
function dueText(due: string | null): string {
  if (!due) return "Due soon"
  const days = differenceInCalendarDays(parseISO(due), new Date())
  if (days <= 0) return "Due today"
  if (days === 1) return "Due tomorrow"
  return `Due ${format(parseISO(due), "EEE, MMM d")}`
}

const SKELETON_ROWS = [0, 1, 2, 3]

function NeedsYouSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col">
      <Skeleton className="mb-2 h-4 w-40" />
      {SKELETON_ROWS.map((row) => (
        <div
          key={row}
          className="flex min-h-13 items-center gap-3.5 border-b py-2 ps-6 max-md:py-3.5"
        >
          <span className="flex grow flex-col gap-1.5">
            <Skeleton className="h-3.5 w-56 max-w-full" />
            <Skeleton className="h-3 w-32" />
          </span>
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}
