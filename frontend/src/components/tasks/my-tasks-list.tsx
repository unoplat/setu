import * as React from "react"
import { Link } from "@tanstack/react-router"
import { differenceInCalendarDays, format, parseISO } from "date-fns"

import {
  CollapseAllButton,
  ProjectGroup,
} from "@/components/app-ui/project-group"
import { StatusDot } from "@/components/app-ui/status-dot"
import { TaskStatusIcon } from "@/components/tasks/task-status-badge"
import type { GroupedListId } from "@/lib/group-collapse-store"
import type { MyTasksGroupBy } from "@/lib/my-tasks-layout-store"
import { isTaskLate, taskDueDay } from "@/lib/needs-you"
import { boardColumnOf, statusTitle, type MyTask } from "@/lib/tasks"
import { todayIso } from "@/lib/todos"
import { cn } from "@/lib/utils"

/** Days ahead "This week" reaches, today excluded. */
const WEEK_DAYS = 7

function isDone(task: MyTask): boolean {
  return task.status === "Completed" || task.status === "Cancelled"
}

type DueBucket = "overdue" | "today" | "week" | "later" | "none" | "done"

const DUE_BUCKETS: readonly {
  id: DueBucket
  title: string
  color?: string
}[] = [
  { id: "overdue", title: "Overdue", color: "var(--reason-overdue)" },
  { id: "today", title: "Due today", color: "var(--reason-due-soon)" },
  { id: "week", title: "This week" },
  { id: "later", title: "Later" },
  { id: "none", title: "No due date" },
  { id: "done", title: "Done" },
]

function dueBucket(task: MyTask, today: string): DueBucket {
  if (isDone(task)) return "done"
  if (isTaskLate(task, today)) return "overdue"
  const due = taskDueDay(task)
  if (!due) return "none"
  if (due === today) return "today"
  const days = differenceInCalendarDays(parseISO(due), parseISO(today))
  return days <= WEEK_DAYS ? "week" : "later"
}

/** Open first, soonest due first, undated last, Done at the end. */
function compareTasks(a: MyTask, b: MyTask): number {
  return (
    Number(isDone(a)) - Number(isDone(b)) ||
    (taskDueDay(a) ?? "9999").localeCompare(taskDueDay(b) ?? "9999") ||
    a.name.localeCompare(b.name)
  )
}

interface ListGroup {
  id: string
  project: string | null
  title: string
  color?: string
  tasks: MyTask[]
}

function groupTasks(
  tasks: readonly MyTask[],
  groupBy: MyTasksGroupBy,
  today: string
): ListGroup[] {
  const sorted = [...tasks].sort(compareTasks)
  if (groupBy === "due") {
    return DUE_BUCKETS.map((bucket) => ({
      id: bucket.id,
      project: null,
      title: bucket.title,
      color: bucket.color,
      tasks: sorted.filter((task) => dueBucket(task, today) === bucket.id),
    })).filter((group) => group.tasks.length > 0)
  }
  const groups = new Map<string, ListGroup>()
  for (const task of sorted) {
    let group = groups.get(task.project)
    if (!group) {
      group = {
        id: task.project,
        project: task.project,
        title: task.project_name,
        tasks: [],
      }
      groups.set(task.project, group)
    }
    group.tasks.push(task)
  }
  return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title))
}

/** "1 overdue · 1 due today"; nothing when neither. */
function projectSummary(tasks: readonly MyTask[], today: string) {
  let overdue = 0
  let dueToday = 0
  for (const task of tasks) {
    const bucket = dueBucket(task, today)
    if (bucket === "overdue") overdue += 1
    else if (bucket === "today") dueToday += 1
  }
  const parts: React.ReactNode[] = []
  if (overdue) {
    parts.push(
      <span key="overdue" className="text-reason-overdue">
        {overdue} overdue
      </span>
    )
  }
  if (dueToday) {
    parts.push(
      <span key="today" className="text-reason-due-soon">
        {dueToday} due today
      </span>
    )
  }
  if (!parts.length) return null
  return parts.flatMap((part, index) =>
    index ? [<span key={`sep-${index}`}>·</span>, part] : [part]
  )
}

/**
 * My tasks as a list (Paper: Envision-Erpnext, My tasks — List): the Tasks
 * the filters let through, under a collapsible header for each Project with
 * its overdue and due-today counts, or for each due-date bucket. Rows carry
 * no Project: the header names it.
 */
export function MyTasksList({
  tasks,
  groupBy,
  list,
}: {
  tasks: readonly MyTask[]
  groupBy: MyTasksGroupBy
  /** What the list remembers its folded groups by. */
  list: GroupedListId
}) {
  const today = todayIso()
  const groups = React.useMemo(
    () => groupTasks(tasks, groupBy, today),
    [tasks, groupBy, today]
  )
  if (!groups.length) {
    return (
      <p className="px-6 py-10 text-center text-sm text-muted-foreground">
        No tasks match these filters.
      </p>
    )
  }
  return (
    // Bounded so a row's due date stays near its title on a wide screen; it
    // keeps to the toolbar's left edge.
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pt-4 pb-10 max-md:px-4">
      <div className="flex w-full max-w-5xl flex-col gap-3">
        {/* The list's own header: what it holds, and "Collapse all" beside it
          rather than alone at the far end. */}
        <div className="flex min-h-8 items-center justify-between gap-3 max-md:min-h-11">
          <p className="min-w-0 truncate text-xs text-muted-foreground max-md:text-compact">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
            {groupBy === "due"
              ? " by due date"
              : ` in ${groups.length} ${groups.length === 1 ? "project" : "projects"}`}
          </p>
          <CollapseAllButton
            list={list}
            projects={groups.map((group) => group.id)}
          />
        </div>
        {groups.map((group) => (
          <ProjectGroup
            key={group.id}
            list={list}
            project={group.project}
            groupId={group.id}
            marker={
              groupBy === "due" ? (
                <StatusDot color={group.color} className="size-2.5" />
              ) : undefined
            }
            title={group.title}
            count={group.tasks.length}
            summary={
              groupBy === "project"
                ? projectSummary(group.tasks, today)
                : undefined
            }
          >
            <ul>
              {group.tasks.map((task) => (
                <MyTaskRow key={task.name} task={task} today={today} />
              ))}
            </ul>
          </ProjectGroup>
        ))}
      </div>
    </div>
  )
}

function MyTaskRow({ task, today }: { task: MyTask; today: string }) {
  const column = boardColumnOf(task.status)
  const due = taskDueDay(task)
  return (
    <li>
      <Link
        to="/projects/$name/tasks/$task"
        params={{ name: task.project, task: task.name }}
        className="flex min-h-12 items-start gap-3 border-b py-2.5 ps-1 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-md:py-3"
      >
        <span
          className="flex h-5 items-center"
          title={statusTitle(task.status)}
        >
          {column ? (
            <TaskStatusIcon column={column} className="size-3.5" />
          ) : null}
          <span className="sr-only">{statusTitle(task.status)}: </span>
        </span>
        <span className="flex min-w-0 grow basis-0 flex-col gap-0.5">
          <span
            className={cn(
              "text-sm font-medium text-foreground max-md:text-subtitle",
              isDone(task) && "text-muted-foreground line-through"
            )}
          >
            {task.subject}
          </span>
          <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground max-md:text-compact">
            <span className="shrink-0 font-mono">{task.name}</span>
            {task.milestone_subject ? (
              <span className="truncate">· {task.milestone_subject}</span>
            ) : null}
          </span>
        </span>
        {due ? <DueLabel task={task} due={due} today={today} /> : null}
      </Link>
    </li>
  )
}

/** "3 days late", "Today", "Tomorrow", "Dec 10". */
function DueLabel({
  task,
  due,
  today,
}: {
  task: MyTask
  due: string
  today: string
}) {
  const days = differenceInCalendarDays(parseISO(due), parseISO(today))
  const late = !isDone(task) && isTaskLate(task, today)
  const text = late
    ? days < 0
      ? `${-days} ${days === -1 ? "day" : "days"} late`
      : "Late"
    : days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : format(parseISO(due), "MMM d")
  return (
    <time
      dateTime={due}
      className={cn(
        "shrink-0 pt-0.5 text-xs font-medium whitespace-nowrap",
        late
          ? "text-reason-overdue"
          : days === 0 && !isDone(task)
            ? "text-reason-due-soon"
            : "text-muted-foreground"
      )}
    >
      {text}
    </time>
  )
}
