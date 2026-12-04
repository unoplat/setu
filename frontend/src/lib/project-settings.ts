import { useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

/** What setu.api.project.get_project_settings returns. */
export interface ProjectSettings {
  name: string
  project_name: string
  /** Saved description HTML, or "" when there is none. */
  description: string
  /** Tasks and subtasks still on the project; deleting is refused above 0. */
  task_count: number
  /** Whether this user may delete the project (creator or Projects Manager). */
  can_delete: boolean
}

/** The Project Settings screen's data, keyed per project for invalidation. */
export function useProjectSettings(name: string) {
  return useFrappeGetQuery<{ message: ProjectSettings }>(
    "setu.api.project.get_project_settings",
    { name },
    queryKeys.projects.settings(name)
  )
}
