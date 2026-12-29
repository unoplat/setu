import * as React from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { AccessState } from "@/lib/access"
import { useFrappe } from "@/lib/frappe-query"
import { endPushOnThisDevice } from "@/lib/push-device"
import { queryKeys } from "@/lib/query-keys"

/**
 * Auth state handed to the router via `RouterProvider` context.
 *
 * Frappe owns the session (cookie-based). `useCurrentUser` reports the
 * signed-in user id, or null for Guest, and `useAccess` fetches the Layer 1
 * Envision access state (`setu.api.access.get_access`). Route guards use this
 * for navigation only; the real access boundary is enforced by Frappe on the
 * server (see docs/adr/0001-reuse-erpnext-project-and-task-records.md).
 */
export interface AuthState {
  /** Frappe user id (usually the email), or null when signed out. */
  currentUser: string | null
  /** Envision app-level access state, or null when signed out / unavailable. */
  access: AccessState | null
}

/** Frappe's own login page, which returns to `redirectTo` after sign-in. */
export function frappeLoginHref(redirectTo: string): string {
  return `/login?redirect-to=${encodeURIComponent(redirectTo)}`
}

/**
 * The `user_id` cookie Frappe sets with a session (Guest when signed out).
 * Read on each check, so a sign-in or sign-out in another tab shows on the
 * next window focus.
 */
export function userIdCookie(): string | null {
  const entry = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("user_id="))
  const value = entry ? decodeURIComponent(entry.slice("user_id=".length)) : ""
  return value && value !== "Guest" ? value : null
}

/**
 * The signed-in user, as the SDK's auth hook reported it, from the shared Query
 * cache. Without a `user_id` cookie there is no session to ask about, so
 * the answer is null without a request. With one, the server confirms it
 * (`frappe.auth.get_logged_user`); a refusal (expired session) is Guest.
 * Re-checked on window focus so a session that ended elsewhere clears it.
 */
export function useCurrentUser() {
  const { auth } = useFrappe()
  const query = useQuery({
    queryKey: queryKeys.auth.currentUser,
    queryFn: async (): Promise<string | null> => {
      if (!userIdCookie()) return null
      try {
        return await auth.getLoggedInUser()
      } catch {
        return null
      }
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  })
  return {
    currentUser: query.data ?? null,
    isLoading: query.isPending,
  }
}

/**
 * Signs out with Frappe, ends push on this device, then drops every cached
 * answer: the next user of this tab must not see the last one's data.
 */
export function useLogout() {
  const { auth } = useFrappe()
  const queryClient = useQueryClient()
  return React.useCallback(async () => {
    await auth.logout()
    // Before the guards leave for the login page, which would cut it short.
    // Never fails, and takes two seconds at most.
    await endPushOnThisDevice()
    // As queryClient.clear(), but the session query stays, set to Guest, so
    // the observer in App.tsx sees the sign-out and the guards redirect.
    await queryClient.cancelQueries()
    queryClient.getMutationCache().clear()
    queryClient.removeQueries({
      predicate: (query) =>
        query.queryKey[0] !== queryKeys.auth.currentUser[0] ||
        query.queryKey[1] !== queryKeys.auth.currentUser[1],
    })
    queryClient.setQueryData(queryKeys.auth.currentUser, null)
  }, [auth, queryClient])
}

/** Frappe v16 Desk home (the apps screen / Desktop). */
export const FRAPPE_DESK_HREF = "/desk"
