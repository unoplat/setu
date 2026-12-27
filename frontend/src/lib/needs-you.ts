import * as React from "react"
import { differenceInCalendarDays, parseISO } from "date-fns"

import { useInbox, type InboxItem } from "@/lib/inbox"
import { taskTypeOf, useMyTasks, type MyTask, type TaskType } from "@/lib/tasks"
import { todayIso } from "@/lib/todos"

/**
 * "Needs you" on Home (Paper: Envision-Erpnext, Home — Needs you): the
 * user's Tasks that are overdue, due soon, waiting on their review or
 * blocked, grouped by Project, most urgent Project first. My tasks supplies
 * the Tasks; the Inbox's unread rows on a Task in Pending Review supply who
 * asked for the review and when.
 */

/** Days ahead "Due soon" reaches, today included. */
const DUE_SOON_DAYS = 7

/** The Status of a Task waiting on a review. */
const REVIEW_STATUS = "Pending Review"

/**
 * Why a row is there. "bug" is an open Bug with no other reason: every open
 * Bug assigned to the user needs them, late or not.
 */
export type NeedsYouReason =
  | "overdue"
  | "due-soon"
  | "review"
  | "blocked"
  | "bug"

/** The reason chips' order; the Bugs chip follows them (by type, not reason). */
export const NEEDS_YOU_REASONS: readonly NeedsYouReason[] = [
  "overdue",
  "due-soon",
  "review",
  "blocked",
]

/** The order rows take inside a Project. */
const ROW_ORDER: Record<NeedsYouReason, number> = {
  blocked: 0,
  overdue: 1,
  review: 2,
  "due-soon": 3,
  bug: 4,
}

/** How urgent a Project with such a row is; lower first. */
const PROJECT_URGENCY: Record<NeedsYouReason, number> = {
  overdue: 0,
  blocked: 1,
  review: 2,
  "due-soon": 3,
  bug: 4,
}

/** Done and Cancelled Tasks ask nothing of anyone. */
function isOpenTask(task: MyTask): boolean {
  return task.status !== "Completed" && task.status !== "Cancelled"
}

/** The ISO day a Task is due, or null without a due date. */
export function taskDueDay(task: {
  exp_end_date: string | null
}): string | null {
  return task.exp_end_date ? task.exp_end_date.slice(0, 10) : null
}

/**
 * Whether an open Task is late: ERPNext's Overdue, or past its due date in
 * any other open Status. Envision keeps a Blocked Task Blocked past its due
 * date (setu.api.task.EnvisionTask.update_status), so the Status alone does
 * not say it.
 */
export function isTaskLate(task: MyTask, today = todayIso()): boolean {
  if (task.status === "Overdue") return true
  const due = taskDueDay(task)
  return isOpenTask(task) && due !== null && due < today
}

/** One row of Needs you: a Task and why it is there. */
export interface NeedsYouItem {
  reason: NeedsYouReason
  /** The Task's ID. */
  name: string
  title: string
  project: string
  projectTitle: string
  /** Story, Task or Bug. */
  type: TaskType
  /** ISO day it is due; null without a due date. */
  due: string | null
  /** When it became Blocked (ISO datetime); blocked rows only. */
  since: string | null
  /** Who asked for the review, and when; review rows from the Inbox only. */
  requestedBy: string | null
  requestedAt: string | null
  /** "holds up Beta launch"; null when nothing more to say. */
  context: string | null
}

/** One Project's rows, Blocked, Overdue, Review then Due soon. */
export interface NeedsYouProject {
  project: string
  title: string
  items: NeedsYouItem[]
  counts: Record<NeedsYouReason, number>
}

/** The Needs you filters: every row, one reason's, or the Bugs (any reason). */
export type NeedsYouFilter = NeedsYouReason | "bugs" | "all"

export interface NeedsYouGroups {
  /** Every row, Projects most urgent first. */
  projects: NeedsYouProject[]
  /** Rows across every Project. */
  total: number
  /** Distinct Projects those rows are on. */
  projectCount: number
  counts: Record<NeedsYouReason, number>
  /** Rows on a Bug, whatever their reason. */
  bugs: number
}

function noCounts(): Record<NeedsYouReason, number> {
  return { overdue: 0, "due-soon": 0, review: 0, blocked: 0, bug: 0 }
}

/** Why an open Task needs the user, if it does. */
function taskReason(task: MyTask, now: Date): NeedsYouReason | null {
  if (!isOpenTask(task)) return null
  if (task.status === "Blocked") return "blocked"
  if (isTaskLate(task, todayIso(now))) return "overdue"
  if (task.status === REVIEW_STATUS) return "review"
  const due = taskDueDay(task)
  if (due && differenceInCalendarDays(parseISO(due), now) < DUE_SOON_DAYS) {
    return "due-soon"
  }
  if (taskTypeOf(task.type) === "Bug") return "bug"
  return null
}

function actorName(item: InboxItem): string {
  return item.actor?.full_name || item.actor?.name || "Someone"
}

/**
 * The rows from the user's Tasks and unread Inbox rows, grouped by Project.
 * An unread assignment or mention on a Task in Pending Review is a review
 * request: it names who asked, and adds the Task when it is not the user's.
 */
export function groupNeedsYou(
  tasks: readonly MyTask[],
  unread: readonly InboxItem[],
  now = new Date()
): NeedsYouGroups {
  const items = new Map<string, NeedsYouItem>()
  for (const task of tasks) {
    const reason = taskReason(task, now)
    if (!reason) continue
    items.set(task.name, {
      reason,
      name: task.name,
      title: task.subject,
      project: task.project,
      projectTitle: task.project_name,
      type: taskTypeOf(task.type),
      due: taskDueDay(task),
      since: reason === "blocked" ? (task.status_since ?? null) : null,
      requestedBy: null,
      requestedAt: null,
      context: task.milestone_subject
        ? `holds up ${task.milestone_subject}`
        : null,
    })
  }
  // Each Task keeps its newest request. The Inbox puts a row back from a snooze
  // by when it returned, so its order is not that of the requests.
  const newestFirst = [...unread].sort(
    (a, b) => Date.parse(b.creation) - Date.parse(a.creation)
  )
  for (const item of newestFirst) {
    const { record } = item
    if (item.read || record.kind !== "task" || record.title === null) continue
    if (record.status !== REVIEW_STATUS || !record.project) continue
    const known = items.get(record.name)
    if (known && (known.reason !== "review" || known.requestedBy)) continue
    const requestedBy = actorName(item)
    items.set(record.name, {
      reason: "review",
      name: record.name,
      title: known?.title ?? record.title,
      project: record.project,
      projectTitle:
        known?.projectTitle ?? record.project_title ?? record.project,
      type: known?.type ?? "Task",
      due: known?.due ?? null,
      since: null,
      requestedBy,
      requestedAt: item.creation,
      context: `${requestedBy.split(" ")[0]} asked you to review`,
    })
  }
  return groupByProject([...items.values()])
}

/** Inside a Project: by reason, then the longest waiting first. */
function compareRows(a: NeedsYouItem, b: NeedsYouItem): number {
  return (
    ROW_ORDER[a.reason] - ROW_ORDER[b.reason] ||
    (a.since ?? "").localeCompare(b.since ?? "") ||
    (a.requestedAt ?? "").localeCompare(b.requestedAt ?? "") ||
    (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
    a.name.localeCompare(b.name)
  )
}

/** A Project's most urgent row: its reason, then its due day. */
function urgency(group: NeedsYouProject): [number, string] {
  let rank = Number.POSITIVE_INFINITY
  let due = "9999"
  for (const item of group.items) {
    const itemRank = PROJECT_URGENCY[item.reason]
    if (itemRank < rank) {
      rank = itemRank
      due = item.due ?? "9999"
    } else if (itemRank === rank && (item.due ?? "9999") < due) {
      due = item.due ?? "9999"
    }
  }
  return [rank, due]
}

function groupByProject(items: readonly NeedsYouItem[]): NeedsYouGroups {
  const byProject = new Map<string, NeedsYouProject>()
  const counts = noCounts()
  let bugs = 0
  for (const item of items) {
    if (item.type === "Bug") bugs += 1
    let group = byProject.get(item.project)
    if (!group) {
      group = {
        project: item.project,
        title: item.projectTitle,
        items: [],
        counts: noCounts(),
      }
      byProject.set(item.project, group)
    }
    group.items.push(item)
    group.counts[item.reason] += 1
    counts[item.reason] += 1
  }
  const projects = [...byProject.values()]
  for (const group of projects) group.items.sort(compareRows)
  projects.sort((a, b) => {
    const [rankA, dueA] = urgency(a)
    const [rankB, dueB] = urgency(b)
    return (
      rankA - rankB ||
      dueA.localeCompare(dueB) ||
      b.items.length - a.items.length ||
      a.title.localeCompare(b.title)
    )
  })
  return {
    projects,
    total: items.length,
    projectCount: projects.length,
    counts,
    bugs,
  }
}

/** The rows narrowed to `projects`; all of them when it is empty. */
export function filterNeedsYou(
  groups: NeedsYouGroups,
  projects: readonly string[]
): NeedsYouGroups {
  if (projects.length === 0) return groups
  const picked = new Set(projects)
  return groupByProject(
    groups.projects
      .filter((group) => picked.has(group.project))
      .flatMap((group) => group.items)
  )
}

/** The rows of one reason, or on a Bug; all of them for "all". */
export function filterNeedsYouByReason(
  groups: NeedsYouGroups,
  filter: NeedsYouFilter
): NeedsYouGroups {
  if (filter === "all") return groups
  return groupByProject(
    groups.projects.flatMap((group) =>
      group.items.filter((item) =>
        filter === "bugs" ? item.type === "Bug" : item.reason === filter
      )
    )
  )
}

/** How many rows each Project has, by Project name. */
export function countNeedsYouByProject(
  groups: NeedsYouGroups
): ReadonlyMap<string, number> {
  return new Map(
    groups.projects.map((group) => [group.project, group.items.length])
  )
}

/**
 * "Needs you" on every Project (`all`, which the project filter counts from)
 * and narrowed to `projects` (`groups`; every Project when it is empty). The
 * Inbox rows are the first page of the unread view on every Project, as the
 * Inbox page and the Inbox card show it, so all three share one cache.
 */
export function useNeedsYou(projects: readonly string[]) {
  const tasks = useMyTasks()
  const inbox = useInbox({ filter: "all", unreadOnly: true, project: null })
  const unread = inbox.data?.pages[0]?.items
  const all = React.useMemo(
    () => groupNeedsYou(tasks.data ?? [], unread ?? []),
    [tasks.data, unread]
  )
  const groups = React.useMemo(
    () => filterNeedsYou(all, projects),
    [all, projects]
  )
  const countsByProject = React.useMemo(
    () => countNeedsYouByProject(all),
    [all]
  )
  return {
    all,
    groups,
    countsByProject,
    isLoading: tasks.isLoading || inbox.isLoading,
    error: tasks.error ?? inbox.error,
  }
}
