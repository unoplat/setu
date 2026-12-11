import {
  differenceInCalendarDays,
  format,
  isSameYear,
  parseISO,
} from "date-fns"
import type { Query } from "@tanstack/react-query"

import { useConfirmCount } from "@/lib/confirm-count"
import { useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

/**
 * A project's milestones. Each one is an ERPNext Task with Is Milestone
 * checked (see setu/api/milestone.py), which is why the server hands back a
 * shape of its own rather than the raw Task fields.
 */

export interface MilestoneAssignee {
  name: string
  full_name: string
  user_image: string | null
}

export interface Milestone {
  name: string
  subject: string
  /** The rich text editor's HTML, or "" when there is none. */
  description: string
  /** ISO days, not the Task's datetimes. */
  start_date: string | null
  due_date: string | null
  status: string
  /**
   * 0–100, from the linked Tasks the user can read: Completed ones out of
   * those that are neither Cancelled nor templates. Not ERPNext's stored
   * progress, which nothing updates.
   */
  progress: number
  done_tasks: number
  total_tasks: number
  assignee: MilestoneAssignee | null
}

/** Shared key so a create can invalidate the list that is on screen. */
export function milestonesKey(project: string) {
  return queryKeys.milestones.list(project)
}

/**
 * Queries holding milestones (a project's list or one milestone), whose
 * progress follows their Tasks: every Task create, save, move or delete
 * invalidates these, since it can change any milestone's count, the one the
 * Task left included. Use as `invalidateQueries(milestoneProgressFilter)`.
 */
export const milestoneProgressFilter = {
  predicate: (query: Query) =>
    query.queryKey[0] === queryKeys.milestones.all[0] &&
    (query.queryKey[1] === queryKeys.milestones.lists()[1] ||
      query.queryKey[1] === queryKeys.milestones.details()[1] ||
      query.queryKey[1] === queryKeys.milestones.due([])[1]),
}

export function useMilestones(project: string) {
  return useFrappeGetQuery<{ message: Milestone[] }>(
    "setu.api.milestone.list_milestones",
    { project },
    milestonesKey(project)
  )
}

/** A milestone as My tasks' Milestone filter offers it, with its Project. */
export interface MilestoneOption {
  name: string
  subject: string
  project: string
  project_name: string
}

/**
 * Every milestone on the Envision-enabled Projects the user can read, by
 * Project (setu.api.milestone.list_milestone_options).
 */
export function useMilestoneOptions() {
  return useFrappeGetQuery<{ message: MilestoneOption[] }>(
    "setu.api.milestone.list_milestone_options",
    undefined,
    queryKeys.milestones.options
  )
}

/** A milestone in Home's "Milestones due", with its Project. */
export interface DueMilestone extends Milestone {
  project: string
  project_name: string
}

/** As many as list_due_milestones returns, so Home can group them. */
const DUE_MILESTONES_LIMIT = 20

/**
 * The 20 open milestones due soonest (overdue first), on every
 * Envision-enabled Project the user can read, or only on `projects` when it
 * has any (setu.api.milestone.list_due_milestones).
 */
export function useDueMilestones(projects: readonly string[]) {
  return useFrappeGetQuery<{ message: DueMilestone[] }>(
    "setu.api.milestone.list_due_milestones",
    projects.length
      ? { projects: JSON.stringify(projects), limit: DUE_MILESTONES_LIMIT }
      : { limit: DUE_MILESTONES_LIMIT },
    queryKeys.milestones.due(projects)
  )
}

/** A milestone as its detail screen needs it (setu.api.milestone.get_milestone). */
export interface MilestoneDetail extends Milestone {
  project: string | null
  project_name: string | null
  owner: string
  /** ISO datetimes with their offsets. */
  creation: string
  modified: string
  /** Whether this user may edit it; read-only viewers get no editor. */
  can_write: boolean
  /** Whether this user may delete it: Envision Administrators only. */
  can_delete: boolean
}

export function milestoneKey(name: string) {
  return queryKeys.milestones.detail(name)
}

export function useMilestone(name: string) {
  return useFrappeGetQuery<{ message: MilestoneDetail }>(
    "setu.api.milestone.get_milestone",
    { name },
    milestoneKey(name)
  )
}

/**
 * How many Tasks deleting the milestone leaves with no milestone, for its
 * confirm (setu.api.milestone.count_linked_tasks).
 */
export function useLinkedTaskCount(name: string) {
  return useConfirmCount<{ tasks: number }>(
    "setu.api.milestone.count_linked_tasks",
    { name },
    queryKeys.milestones.linkedTaskCount(name)
  )
}

/** The milestone's timeline (setu.api.milestone.get_milestone_activity). */
export function milestoneActivityKey(name: string) {
  return queryKeys.milestones.activity(name)
}

/** "Apr 14, 2026": one ISO day, as the screens show it. */
export function formatDay(value: string): string {
  return format(parseISO(value), "MMM d, yyyy")
}

/** "Apr 14", with the year only when it is not this one. */
export function formatShortDay(value: string, today = new Date()): string {
  const date = parseISO(value)
  return format(date, isSameYear(date, today) ? "MMM d" : "MMM d, yyyy")
}

/**
 * What a due date means today: "Due in 3 days", "Due today", "2 days
 * overdue". `overdue` is false for the past cases, so the page can colour
 * only those.
 */
export function dueHint(
  due: string,
  today = new Date()
): { text: string; overdue: boolean } {
  const days = differenceInCalendarDays(parseISO(due), today)
  if (days < 0) {
    return {
      text: days === -1 ? "1 day overdue" : `${-days} days overdue`,
      overdue: true,
    }
  }
  const text =
    days === 0
      ? "Due today"
      : days === 1
        ? "Due tomorrow"
        : days < 14
          ? `Due in ${days} days`
          : `Due in ${Math.round(days / 7)} weeks`
  return { text, overdue: false }
}

/** "Apr 14 – Apr 24, 2026", or "Due Apr 24, 2026" without a start. */
export function formatDateRange(
  start: string | null,
  due: string | null
): string {
  if (!due) return start ? `From ${formatDay(start)}` : "No dates"
  if (!start) return `Due ${formatDay(due)}`
  const [from, to] = [parseISO(start), parseISO(due)]
  const fromFormat = isSameYear(from, to) ? "MMM d" : "MMM d, yyyy"
  return `${format(from, fromFormat)} – ${format(to, "MMM d, yyyy")}`
}
