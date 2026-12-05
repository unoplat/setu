import { useFrappeGetCall } from "frappe-react-sdk"

export const ACCESS_KEY = "envision:access"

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
}

export function useAccess(user?: string | null) {
  const result = useFrappeGetCall<{ message: AccessPayload }>(
    "setu.api.access.get_access",
    undefined,
    user ? `${ACCESS_KEY}:${user}` : null,
    { revalidateOnFocus: true }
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
      }
    : null

  return {
    ...result,
    access,
  }
}
