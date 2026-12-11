import { useFrappeGetQuery } from "@/lib/frappe-query"
import type { MilestoneAssignee } from "@/lib/milestones"
import { queryKeys } from "@/lib/query-keys"

/**
 * Everyone a milestone or a task can be assigned to. With a `project`, the
 * people who can open it (its members and Envision Administrators); without
 * one (My tasks), the people the user shares a project with. Each list is
 * fetched once under its own key and filtered in the browser rather than
 * re-queried per keystroke.
 */

export type Assignee = MilestoneAssignee

export function useAssignees(project?: string | null) {
  return useFrappeGetQuery<{ message: Assignee[] }>(
    "setu.api.user.list_assignees",
    project ? { project } : undefined,
    queryKeys.assignees.list(project ?? null)
  )
}

/** Two letters for an avatar with no image, as the screens show them. */
export function initials(assignee: Assignee): string {
  const parts = (assignee.full_name || assignee.name)
    .split(/[\s@._-]+/)
    .filter(Boolean)
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0] ?? ""]
  return letters
    .map((part) => (part ?? "").charAt(0))
    .join("")
    .toUpperCase()
}
