import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"

import { useConfirmCount } from "@/lib/confirm-count"
import { useFrappe, useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

/**
 * Project members (Layer 2): who may open an Envision project besides the
 * Envision Administrators, whose access is implicit and who are never listed.
 * setu/api/member.py. Anyone who can open the project reads the list; only
 * administrators (`can_manage`) add and remove people, which the server
 * checks again on every call.
 */

export interface ProjectMember {
  user: string
  full_name: string
  user_image: string | null
  added_by: string
  added_by_name: string
  /** ISO datetime with its offset. */
  added_on: string
}

export interface ProjectMembers {
  /** First added first. */
  members: ProjectMember[]
  /** Whether this user may add and remove members (an administrator). */
  can_manage: boolean
}

export interface MemberCandidate {
  name: string
  full_name: string | null
  user_image: string | null
}

/** An Envision Administrator, as setu.api.member.list_administrators lists them. */
export interface EnvisionAdministrator {
  user: string
  full_name: string
  user_image: string | null
}

/**
 * Everyone holding Envision Administrator (not the built-in Administrator
 * account), for the read-only list in Settings: they open every project and
 * are the people to ask for access.
 */
export function useEnvisionAdministrators() {
  return useFrappeGetQuery<{ message: EnvisionAdministrator[] }>(
    "setu.api.member.list_administrators",
    undefined,
    queryKeys.members.administrators
  )
}

/** The realtime event sent to a user added to or removed from a project. */
export const MEMBERSHIP_EVENT = "envision_projects"

export interface MembershipEvent {
  project: string
  action: "added" | "removed"
}

export function membersKey(project: string) {
  return queryKeys.members.list(project)
}

export function useProjectMembers(project: string) {
  return useFrappeGetQuery<{ message: ProjectMembers }>(
    "setu.api.member.list_members",
    { project },
    membersKey(project)
  )
}

const CANDIDATE_LIMIT = 20

/**
 * Envision Users who could join the project, searched on the server as the
 * picker's query changes. Only fetched while the picker is open (`enabled`).
 */
export function useMemberCandidates(
  project: string,
  search: string,
  enabled: boolean
) {
  const term = search.trim()
  return useFrappeGetQuery<{ message: MemberCandidate[] }>(
    "setu.api.member.list_member_candidates",
    { project, search_term: term, limit: CANDIDATE_LIMIT },
    queryKeys.members.candidates(project, term),
    {
      enabled,
      staleTime: 0,
      refetchOnWindowFocus: false,
      placeholderData: (previous) => previous,
    }
  )
}

/** How many open tasks the person is still assigned, for the remove confirm. */
export function useMemberRemovalImpact(project: string, user: string) {
  return useConfirmCount<{ open_task_count: number }>(
    "setu.api.member.get_member_removal_impact",
    { project, user },
    queryKeys.members.removalImpact(project, user)
  )
}

/**
 * Adding and removing members. Each answers with the new list, which
 * replaces the cached one; the pickers of that project offer different people
 * afterwards, so their lists are refreshed too.
 */
export function useMemberActions(project: string) {
  const { call } = useFrappe()
  const queryClient = useQueryClient()

  const show = React.useCallback(
    (next: ProjectMembers) => {
      queryClient.setQueryData(membersKey(project), { message: next })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.members.candidates(project, "").slice(0, 3),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.assignees.all,
      })
    },
    [queryClient, project]
  )

  const add = React.useCallback(
    async (users: string[]) => {
      const { message } = await call.post<{ message: ProjectMembers }>(
        "setu.api.member.add_members",
        { project, users }
      )
      show(message)
      return message
    },
    [call, project, show]
  )

  const remove = React.useCallback(
    async (user: string) => {
      const { message } = await call.post<{ message: ProjectMembers }>(
        "setu.api.member.remove_member",
        { project, user }
      )
      show(message)
      // Removing someone unassigns them from the project's tasks and
      // milestones and clears the modules they led, so those lists change.
      for (const queryKey of [
        queryKeys.tasks.all,
        queryKeys.milestones.all,
        queryKeys.modules.list(project),
      ]) {
        void queryClient.invalidateQueries({ queryKey })
      }
      return message
    },
    [call, project, queryClient, show]
  )

  return { add, remove }
}

/**
 * Paper L2 · 04a/04b: the server tells a user's open tabs when they are
 * added to or removed from a project (`envision_projects`, setu/access.py).
 * The sidebar's projects and the access state are refreshed, and so is that
 * project's own read, which the project layout watches: a user inside a
 * project they were just removed from sees "Project not available" at once.
 * My tasks, the Inbox and ⌘K results refresh too. On reconnect, for anything
 * missed meanwhile, the same lists and every open project read are refreshed. Raw socket listeners, as
 * useInboxEvents (lib/inbox.ts) uses.
 */
export function useMembershipEvents() {
  const { socket } = useFrappe()
  const queryClient = useQueryClient()
  React.useEffect(() => {
    if (!socket) return
    // Everything that lists records across projects: the sidebar, access,
    // My tasks, the Inbox (list and counts) and ⌘K results, so a project the
    // user just left drops out of all of them without a reload.
    const refreshProjects = () => {
      for (const queryKey of [
        queryKeys.projects.list,
        queryKeys.auth.accessAll,
        queryKeys.tasks.mine,
        queryKeys.inbox.all,
        queryKeys.search.all,
        queryKeys.messages.all,
        queryKeys.milestones.options,
      ]) {
        void queryClient.invalidateQueries({ queryKey })
      }
    }
    const onMembership = (event: Partial<MembershipEvent> | undefined) => {
      refreshProjects()
      const project = event?.project
      if (!project) return
      void queryClient.invalidateQueries({
        queryKey: queryKeys.doc("Project", project),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projects.settings(project),
      })
      void queryClient.invalidateQueries({ queryKey: membersKey(project) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.assignees.all })
    }
    socket.on(MEMBERSHIP_EVENT, onMembership)
    const onReconnect = () => {
      refreshProjects()
      void queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === "doc" && query.queryKey[1] === "Project",
      })
    }
    socket.on("connect", onReconnect)
    return () => {
      socket.off(MEMBERSHIP_EVENT, onMembership)
      socket.off("connect", onReconnect)
    }
  }, [socket, queryClient])
}
