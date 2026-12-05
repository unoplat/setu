import { useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

export interface AccessPayload {
  version: number
  user: string
  full_name: string
  user_image: string | null
  has_access: boolean
  is_admin: boolean
  role_label: "Administrator" | "Member" | null
  can_read_projects: boolean
  can_create_projects: boolean
  can_open_desk: boolean
}

export interface AccessState {
  user: string
  fullName: string
  userImage: string | null
  hasAccess: boolean
  isAdmin: boolean
  roleLabel: "Administrator" | "Member" | null
  canReadProjects: boolean
  canCreateProjects: boolean
  canOpenDesk: boolean
}

export function useAccess(user?: string | null) {
  const result = useFrappeGetQuery<{ message: AccessPayload }>(
    "setu.api.access.get_access",
    undefined,
    queryKeys.auth.access(user ?? ""),
    {
      enabled: Boolean(user),
      refetchOnWindowFocus: true,
    }
  )

  const payload = result.data?.message
  const access: AccessState | null = payload
    ? {
        user: payload.user,
        fullName: payload.full_name,
        userImage: payload.user_image,
        hasAccess: payload.has_access,
        isAdmin: payload.is_admin,
        roleLabel: payload.role_label,
        canReadProjects: payload.can_read_projects,
        canCreateProjects: payload.can_create_projects,
        canOpenDesk: payload.can_open_desk,
      }
    : null

  return {
    ...result,
    access,
  }
}
