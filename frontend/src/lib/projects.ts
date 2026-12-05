import { useQuery } from "@tanstack/react-query"

import { useFrappe } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

export interface ProjectSummary {
  name: string
  project_name: string
  status?: string
}

/**
 * Projects listed in the sidebar and on the Projects landing screen: open
 * projects flagged as managed in Envision. Cached under
 * `queryKeys.projects.list`, which a create, rename or delete invalidates.
 */
export function useProjects(enabled = true) {
  const { db } = useFrappe()
  return useQuery({
    queryKey: queryKeys.projects.list,
    queryFn: () =>
      db.getDocList<ProjectSummary>("Project", {
        fields: ["name", "project_name"],
        filters: [
          ["status", "=", "Open"],
          ["envision_enabled", "=", 1],
        ],
        orderBy: { field: "modified", order: "desc" },
        limit: 50,
      }),
    enabled,
  })
}
