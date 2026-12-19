import { useCallback } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { z } from "zod"
import {
  useFrappeGetQuery,
  useFrappePost,
  useInvalidate,
} from "@/lib/frappe-query"
import { useInboxEvents, type InboxPerson } from "@/lib/inbox"
import { queryKeys } from "@/lib/query-keys"

export const categories = [
  "Announcement",
  "Update",
  "Decision",
  "Question",
] as const
const text = z
  .union([z.string(), z.number(), z.boolean()])
  .transform(String)
  .optional()
  .catch(undefined)
export const boardSearch = z.object({
  category: z.enum(categories).optional().catch(undefined),
  tag: text,
  author: text,
  q: text,
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  archived: z.boolean().optional().catch(undefined),
  sort: z.enum(["activity", "newest"]).optional().catch(undefined),
})
export type BoardFilters = z.output<typeof boardSearch>
export type Category = "" | (typeof categories)[number]
export type Person = InboxPerson
export interface MessageRow {
  name: string
  title: string
  project: string
  category: Category
  author: Person
  creation: string
  last_activity_at: string
  edited_at: string | null
  previous_last_read_at: string | null
  is_unread: boolean
  unread_comment_count: number
  comment_count: number
  is_pinned: boolean
  is_archived: boolean
  can_delete: boolean
  can_pin?: boolean
  can_archive?: boolean
  summary: string
  match_excerpt: string | null
  tags: string[]
}

export interface Attachment {
  name: string
  file_name: string
  file_url: string
  file_size: number | null
}
export interface MessageDetail extends MessageRow {
  content: string
  project_name: string
  can_edit: boolean
  can_pin: boolean
  can_archive: boolean
  is_following: boolean
  followers: Person[]
  attachments: Attachment[]
}

export const messageApi = "setu.api.board_message."
const keys = queryKeys.messages
type Rows = { message: MessageRow[] }
type Counts = { message: Record<string, number> }
export function useMessages(
  project: string,
  filters: BoardFilters = {},
  enabled = true
) {
  const { category, tag, author, q, from, to, archived, sort } = filters
  return useFrappeGetQuery<Rows>(
    messageApi + "list_messages",
    {
      project,
      category,
      tag,
      author,
      query: q,
      from_date: from,
      to_date: to,
      include_archived: archived ? 1 : 0,
      sort,
    },
    keys.list(project, filters),
    { enabled }
  )
}
export function useMessage(name: string) {
  // Opening must always sample the server's read marker, not a cached detail.
  return useFrappeGetQuery<{ message: MessageDetail }>(
    messageApi + "get_message",
    { name },
    keys.detail(name),
    { refetchOnMount: "always" }
  )
}
export function useBoardCounts() {
  return useFrappeGetQuery<Counts>(
    messageApi + "get_unread_board_counts",
    {},
    keys.unreadCounts
  )
}
export function useBoardEvents() {
  const invalidate = useInvalidate()
  useInboxEvents(
    useCallback(() => {
      void invalidate(keys.unreadCounts)
      void invalidate({
        queryKey: keys.all,
        predicate: (q) => q.queryKey[1] === "list",
      })
    }, [invalidate])
  )
}
export function useNotifiable(project: string, query = "", enabled = true) {
  return useFrappeGetQuery<{
    message: { users: Person[]; total_count: number }
  }>(
    messageApi + "list_notifiable_users",
    { project, query },
    keys.notifiable(project, query),
    { enabled }
  )
}
export function useRefreshBoard() {
  const invalidate = useInvalidate()
  return useCallback(
    (project: string, name?: string) => {
      void invalidate(keys.lists(project))
      void invalidate(keys.unreadCounts)
      if (name) {
        void invalidate(keys.detail(name))
        void invalidate(keys.activity(name))
      }
    },
    [invalidate]
  )
}

export function useBoardActions() {
  const client = useQueryClient()
  const refresh = useRefreshBoard()
  const pin = useFrappePost(messageApi + "pin_message")
  const archive = useFrappePost<{
    message: MessageDetail & { was_pinned: boolean }
  }>(messageApi + "set_archived")
  const read = useFrappePost(messageApi + "mark_message_read")
  const unread = useFrappePost(messageApi + "mark_message_unread")
  const all = useFrappePost(messageApi + "mark_all_messages_read")
  const remove = useFrappePost(messageApi + "delete_message")
  const follow = useFrappePost(messageApi + "set_following")

  // Update every cached filter, including the unfiltered pin picker. Refetch
  // on either outcome: another reader may have taken the last pin meanwhile.
  async function change<T>(
    row: MessageRow,
    patch: Partial<MessageRow>,
    send: () => Promise<T>,
    replace?: string
  ) {
    const { project, name } = row
    const queryKey = keys.lists(project)
    const detail = keys.detail(name)
    await Promise.all([
      client.cancelQueries({ queryKey }),
      client.cancelQueries({ queryKey: detail }),
    ])
    // Keep a rollback for just the fields we touched. A failed read shouldn't
    // roll back a different message's pin, or a realtime edit to its title.
    const original = Object.fromEntries(
      Object.keys(patch).map((key) => [key, row[key as keyof MessageRow]])
    )
    const countDelta =
      row.is_archived ||
      patch.is_unread === undefined ||
      patch.is_unread === row.is_unread
        ? 0
        : patch.is_unread
          ? 1
          : -1
    function update(rollback: boolean) {
      function apply<R extends MessageRow>(item: R) {
        if (item.name === name)
          return { ...item, ...(rollback ? original : patch) }
        if (item.name === replace) return { ...item, is_pinned: rollback }
        return item
      }
      client.setQueriesData<Rows>({ queryKey }, (old) => {
        if (!old) return old
        // A sixth pin must go through the swap dialog, never flash on screen.
        if (
          !rollback &&
          patch.is_pinned &&
          !replace &&
          old.message.filter((m) => m.is_pinned).length >= 5
        )
          return old
        return { message: old.message.map(apply) }
      })
      client.setQueryData<{ message: MessageDetail }>(
        detail,
        (old) => old && { message: apply(old.message) }
      )
      if (countDelta)
        updateCount(project, (n) =>
          Math.max(0, n + (rollback ? -countDelta : countDelta))
        )
    }
    update(false)
    try {
      return await send()
    } catch (error) {
      update(true)
      throw error
    } finally {
      refresh(project, name)
      if (replace)
        void client.invalidateQueries({ queryKey: keys.detail(replace) })
      if (patch.is_unread === false)
        void client.invalidateQueries({ queryKey: queryKeys.inbox.all })
      if (patch.is_archived !== undefined)
        void client.invalidateQueries({ queryKey: queryKeys.search.all })
    }
  }
  function updateCount(project: string, update: (n: number) => number) {
    client.setQueryData<Counts>(
      keys.unreadCounts,
      (old) =>
        old && {
          message: {
            ...old.message,
            [project]: update(old.message[project] ?? 0),
          },
        }
    )
  }
  return {
    pin: (row: MessageRow, replace?: string) =>
      change(
        row,
        { is_pinned: !row.is_pinned },
        () =>
          pin.call({
            name: row.name,
            is_pinned: row.is_pinned ? 0 : 1,
            replace,
          }),
        replace
      ),
    archive: (row: MessageRow, restorePin = false) =>
      change(
        row,
        { is_archived: !row.is_archived, is_pinned: restorePin },
        () =>
          archive.call({
            name: row.name,
            is_archived: row.is_archived ? 0 : 1,
            restore_pin: restorePin ? 1 : 0,
          })
      ),
    read: (row: MessageRow, markUnread = false) =>
      change(row, { is_unread: markUnread, unread_comment_count: 0 }, () =>
        (markUnread ? unread : read).call({ name: row.name })
      ),
    async readAll(project: string) {
      const queryKey = keys.lists(project)
      await client.cancelQueries({ queryKey })
      const previous = client.getQueriesData<Rows>({ queryKey })
      const count = client.getQueryData<Counts>(keys.unreadCounts)?.message[
        project
      ]
      updateCount(project, () => 0)
      client.setQueriesData<Rows>(
        { queryKey },
        (old) =>
          old && {
            message: old.message.map((row) =>
              row.is_archived
                ? row
                : { ...row, is_unread: false, unread_comment_count: 0 }
            ),
          }
      )
      try {
        await all.call({ project })
      } catch (error) {
        for (const [key, rows] of previous) client.setQueryData(key, rows)
        if (count !== undefined) updateCount(project, () => count)
        throw error
      } finally {
        refresh(project)
      }
    },
    async follow(row: MessageDetail) {
      await follow.call({ name: row.name, following: row.is_following ? 0 : 1 })
      await client.invalidateQueries({ queryKey: keys.detail(row.name) })
    },
    async remove(row: MessageRow) {
      await remove.call({ name: row.name })
      refresh(row.project)
      void client.invalidateQueries({ queryKey: queryKeys.search.all })
      void client.invalidateQueries({ queryKey: queryKeys.inbox.all })
    },
  }
}
