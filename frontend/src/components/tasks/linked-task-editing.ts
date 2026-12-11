import * as React from "react"

import { useIsMobile } from "@/hooks/use-mobile"
import {
  projectTasksKey,
  useUpdateTaskField,
  type TaskFieldPatch,
  type TaskSummary,
} from "@/lib/tasks"

/**
 * What lets a listed Task's fields save where they are shown (Paper 09n–09p
 * and the mobile Subtasks list). Set by the table's host when the user may
 * edit the Tasks; without it the cells only show.
 */
export interface LinkedTaskEditing {
  save: (task: TaskSummary, patch: TaskFieldPatch) => void
  /** A Subtask may not be due after its parent. */
  maxDue?: string
  /** Read once for every picker on the page: a sheet, not a menu. */
  isMobile: boolean
}

export const LinkedTaskEditContext =
  React.createContext<LinkedTaskEditing | null>(null)

/**
 * What the cells save through, or null when they only show. Saves go to the
 * Project's Task list, which every linked table is filtered from.
 */
export function useLinkedTaskEditing(
  project: string,
  canEdit: boolean,
  maxDue: string | undefined
): LinkedTaskEditing | null {
  const listKey = React.useMemo(() => projectTasksKey(project), [project])
  const update = useUpdateTaskField<TaskSummary>(listKey)
  const isMobile = useIsMobile()
  return React.useMemo(
    () =>
      canEdit
        ? { save: (task, patch) => void update(task, patch), maxDue, isMobile }
        : null,
    [canEdit, update, maxDue, isMobile]
  )
}
