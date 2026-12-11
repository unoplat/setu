import { Link } from "@tanstack/react-router"
import { differenceInCalendarDays, format, parseISO } from "date-fns"
import { CheckIcon } from "lucide-react"

import { ProjectChip } from "@/components/projects-home/project-chip"
import { RelativeTime } from "@/components/relative-time"
import { Skeleton } from "@/components/ui/skeleton"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { inboxLink } from "@/lib/inbox"
import {
  isTaskLate,
  type NeedsYouGroups,
  type NeedsYouInboxRecord,
  type NeedsYouTask,
} from "@/lib/needs-you"
import { statusTitle } from "@/lib/tasks"
import { cn } from "@/lib/utils"
import type { FrappeError } from "frappe-react-sdk"

/**
 * "Needs you" (Paper: C1b · Home — All projects): the user's own work across
 * Projects, most urgent first, in three groups. Each row keeps its ID, title,
 * Project and date in fixed slots so the columns line up. Empty groups are
 * left out; with nothing at all, a calm "all caught up".
 */
export function NeedsYouList({
  groups,
  isLoading,
  error,
  projectTitles,
}: {
  groups: NeedsYouGroups
  isLoading: boolean
  error: FrappeError | null
  projectTitles: ReadonlyMap<string, string>
}) {
  if (isLoading) return <NeedsYouSkeleton />
  if (error) {
    return (
      <p role="alert" className="text-compact text-destructive">
        Couldn&apos;t load what needs you: {frappeErrorMessage(error)}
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
            No overdue, waiting or upcoming tasks. New items show up here
            first.
          </p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      {groups.urgent.length ? (
        <Group
          id="needs-you-urgent"
          title="Overdue & due today"
          dotClassName="bg-destructive"
          count={groups.urgent.length}
        >
          {groups.urgent.map((entry) => (
            <TaskRow key={entry.task.name} entry={entry} />
          ))}
        </Group>
      ) : null}
      {groups.waiting.length ? (
        <Group
          id="needs-you-waiting"
          title="Waiting on you"
          dotClassName="bg-sidebar-primary"
          count={groups.waiting.length}
        >
          {groups.waiting.map((entry) => (
            <InboxRow
              key={entry.item.name}
              entry={entry}
              projectTitles={projectTitles}
            />
          ))}
        </Group>
      ) : null}
      {groups.later.length ? (
        <Group
          id="needs-you-later"
          title="Later this week"
          dotClassName="bg-muted-foreground"
          count={groups.later.length}
        >
          {groups.later.map((entry) => (
            <TaskRow key={entry.task.name} entry={entry} />
          ))}
        </Group>
      ) : null}
    </div>
  )
}

function Group({
  id,
  title,
  dotClassName,
  count,
  children,
}: {
  id: string
  title: string
  dotClassName: string
  count: number
  children: React.ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <h3
        id={id}
        className="flex h-7 items-center gap-2 border-b pb-1 text-compact"
      >
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", dotClassName)}
        />
        <span className="font-semibold text-foreground">{title}</span>
        <span className="text-muted-foreground tabular-nums">{count}</span>
      </h3>
      <ul>{children}</ul>
    </section>
  )
}

// Desktop: ID, title and reason, Project, date in fixed columns. Phone: the
// title and reason, then a meta line with the ID, Project and date in fixed
// slots, so the columns still line up row to row.
const ROW_CLASS =
  "grid min-h-13 grid-cols-[--spacing(17)_minmax(0,1fr)_--spacing(27.5)_--spacing(21)] items-center gap-x-3.5 border-b py-2 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-md:grid-cols-[--spacing(16)_minmax(0,1fr)_--spacing(22)] max-md:gap-x-3 max-md:py-3.5"

function Row({
  id,
  title,
  reason,
  chip,
  date,
}: {
  id: string
  title: string
  reason: string
  chip: React.ReactNode
  date: React.ReactNode
}) {
  return (
    <>
      <span className="flex min-w-0 flex-col gap-0.5 md:col-start-2 md:row-start-1 max-md:col-span-3">
        <span className="truncate text-sm font-medium text-foreground max-md:line-clamp-2 max-md:text-subtitle max-md:whitespace-normal">
          {title}
        </span>
        <span className="truncate text-xs text-muted-foreground max-md:text-compact">
          {reason}
        </span>
      </span>
      <span className="truncate font-mono text-xs text-muted-foreground md:col-start-1 md:row-start-1 max-md:flex max-md:h-6 max-md:items-end">
        {id}
      </span>
      <span className="min-w-0 max-md:flex max-md:h-6 max-md:items-end">
        {chip}
      </span>
      <span className="text-right text-xs font-medium whitespace-nowrap max-md:flex max-md:h-6 max-md:items-end max-md:justify-end">
        {date}
      </span>
    </>
  )
}

function TaskRow({ entry }: { entry: NeedsYouTask }) {
  const { task, due } = entry
  const late = isTaskLate(task)
  const reason = ["Assigned to you", statusTitle(task.status)]
  if (task.status === "Overdue") reason.pop()
  if (task.milestone_subject) reason.push(`holds up ${task.milestone_subject}`)
  return (
    <li>
      <Link
        to="/projects/$name/tasks/$task"
        params={{ name: task.project, task: task.name }}
        className={ROW_CLASS}
      >
        <Row
          id={task.name}
          title={task.subject}
          reason={reason.join(" · ")}
          chip={
            <ProjectChip project={task.project} title={task.project_name} />
          }
          date={<DueDate due={due} late={late} />}
        />
      </Link>
    </li>
  )
}

/** "2 days late", "Today", "Thu, Dec 10". */
function DueDate({ due, late }: { due: string; late: boolean }) {
  const days = differenceInCalendarDays(parseISO(due), new Date())
  const text = late
    ? days === -1
      ? "1 day late"
      : days < 0
        ? `${-days} days late`
        : "Late"
    : days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : format(parseISO(due), "EEE, MMM d")
  return (
    <time
      dateTime={due}
      className={cn(
        late
          ? "text-destructive"
          : days === 0
            ? "text-warning"
            : "text-muted-foreground"
      )}
    >
      {text}
    </time>
  )
}

function InboxRow({
  entry,
  projectTitles,
}: {
  entry: NeedsYouInboxRecord
  projectTitles: ReadonlyMap<string, string>
}) {
  const { item, mentioned } = entry
  const { record } = item
  const link = inboxLink(record)
  const actor = item.actor?.full_name || item.actor?.name || "Someone"
  const reason = mentioned
    ? `${actor} mentioned you`
    : item.type === "Assignment"
      ? `${actor} assigned you`
      : item.summary
  const projectTitle =
    record.project_title ??
    (record.project ? projectTitles.get(record.project) : undefined)
  const row = (
    <Row
      id={
        record.kind === "task" || record.kind === "milestone" ? record.name : ""
      }
      title={record.title ?? record.name}
      reason={reason}
      chip={
        record.project && projectTitle ? (
          <ProjectChip project={record.project} title={projectTitle} />
        ) : null
      }
      date={
        <span className="font-normal text-muted-foreground">
          <RelativeTime value={item.creation} />
        </span>
      }
    />
  )
  return (
    <li>
      {link ? (
        <Link {...link} className={ROW_CLASS}>
          {row}
        </Link>
      ) : (
        <div className={ROW_CLASS}>{row}</div>
      )}
    </li>
  )
}

const SKELETON_ROWS = [0, 1, 2, 3]

function NeedsYouSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col">
      <Skeleton className="mb-2 h-4 w-40" />
      {SKELETON_ROWS.map((row) => (
        <div
          key={row}
          className="flex min-h-13 items-center gap-3.5 border-b py-2 max-md:py-3.5"
        >
          <Skeleton className="h-3 w-14 max-md:hidden" />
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
