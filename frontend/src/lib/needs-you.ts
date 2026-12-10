import * as React from "react"
import { differenceInCalendarDays, parseISO } from "date-fns"

import { useInbox, type InboxItem } from "@/lib/inbox"
import { useMyTasks, type MyTask } from "@/lib/tasks"
import { todayIso } from "@/lib/todos"

/**
 * "Needs you" on Home (Paper: C1b · Home — All projects): what
 * the signed-in user should look at, most urgent first, from data other
 * screens already load. My tasks supplies the open Tasks assigned to them
 * with a due date; the Inbox's unread rows supply what others are waiting on
 * them for (mentions and new assignments).
 */

/** Days ahead "Later this week" reaches, today excluded. */
const LATER_DAYS = 7

/** Done and Cancelled Tasks ask nothing of anyone. */
function isOpenTask(task: MyTask): boolean {
  return task.status !== "Completed" && task.status !== "Cancelled"
}

/** The ISO day a Task is due, or null without a due date. */
export function taskDueDay(task: MyTask): string | null {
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

/** A Task in "Overdue & due today" or "Later this week". */
export interface NeedsYouTask {
  kind: "task"
  task: MyTask
  /** ISO day. */
  due: string
}

/** An unread Inbox record in "Waiting on you": its newest unread row. */
export interface NeedsYouInboxRecord {
  kind: "inbox"
  item: InboxItem
  /** Whether any unread row on the record is a mention. */
  mentioned: boolean
}

export interface NeedsYouGroups {
  urgent: NeedsYouTask[]
  waiting: NeedsYouInboxRecord[]
  later: NeedsYouTask[]
  /** Items across the three groups. */
  total: number
  /** Distinct Projects those items are on. */
  projectCount: number
}

/**
 * The three groups from the user's Tasks and unread Inbox rows, on every
 * Project. A record already listed as a dated Task is not listed again as
 * waiting.
 */
export function groupNeedsYou(
  tasks: readonly MyTask[],
  unread: readonly InboxItem[],
  now = new Date()
): NeedsYouGroups {
  const today = todayIso(now)
  const urgent: NeedsYouTask[] = []
  const later: NeedsYouTask[] = []
  for (const task of tasks) {
    if (!isOpenTask(task)) continue
    const due = taskDueDay(task)
    if (isTaskLate(task, today) || due === today) {
      urgent.push({ kind: "task", task, due: due ?? today })
    } else if (
      due &&
      differenceInCalendarDays(parseISO(due), now) <= LATER_DAYS
    ) {
      later.push({ kind: "task", task, due })
    }
  }
  const byDue = (a: NeedsYouTask, b: NeedsYouTask) =>
    a.due.localeCompare(b.due) || a.task.name.localeCompare(b.task.name)
  urgent.sort(byDue)
  later.sort(byDue)

  const listed = new Set([...urgent, ...later].map((entry) => entry.task.name))
  const records = new Map<string, NeedsYouInboxRecord>()
  // Unread rows come newest first, so each record keeps its newest row.
  for (const item of unread) {
    if (item.read || item.record.title === null) continue
    const { kind, name } = item.record
    if ((kind === "task" || kind === "milestone") && listed.has(name)) continue
    const key = `${kind}:${name}`
    const known = records.get(key)
    if (known) {
      known.mentioned ||= item.type === "Mention"
    } else {
      records.set(key, {
        kind: "inbox",
        item,
        mentioned: item.type === "Mention",
      })
    }
  }
  return withTotals(urgent, [...records.values()], later)
}

/** The Project an item is on; null for an Inbox record without one. */
function itemProject(entry: NeedsYouTask | NeedsYouInboxRecord): string | null {
  return entry.kind === "task" ? entry.task.project : entry.item.record.project
}

function withTotals(
  urgent: NeedsYouTask[],
  waiting: NeedsYouInboxRecord[],
  later: NeedsYouTask[]
): NeedsYouGroups {
  const projects = new Set(
    [...urgent, ...waiting, ...later].flatMap((entry) => {
      const project = itemProject(entry)
      return project ? [project] : []
    })
  )
  return {
    urgent,
    waiting,
    later,
    total: urgent.length + waiting.length + later.length,
    projectCount: projects.size,
  }
}

/** The groups narrowed to `projects`; all of them when it is empty. */
export function filterNeedsYou(
  groups: NeedsYouGroups,
  projects: readonly string[]
): NeedsYouGroups {
  if (projects.length === 0) return groups
  const picked = new Set(projects)
  const keep = (entry: NeedsYouTask | NeedsYouInboxRecord) => {
    const project = itemProject(entry)
    return project !== null && picked.has(project)
  }
  return withTotals(
    groups.urgent.filter(keep),
    groups.waiting.filter(keep),
    groups.later.filter(keep)
  )
}

/** How many items each Project has, by Project name. */
export function countNeedsYouByProject(
  groups: NeedsYouGroups
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  for (const entry of [...groups.urgent, ...groups.waiting, ...groups.later]) {
    const project = itemProject(entry)
    if (project) counts.set(project, (counts.get(project) ?? 0) + 1)
  }
  return counts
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
