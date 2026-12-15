import { useCallback, useEffect } from "react"
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query"
import { linkOptions } from "@tanstack/react-router"

import { useFrappe, useFrappeGetQuery } from "@/lib/frappe-query"
import type { InboxView } from "@/lib/inbox-store"
import { queryKeys } from "@/lib/query-keys"

/**
 * The Inbox (Paper: 10c): the Notification Log rows Frappe writes for the
 * signed-in user on Envision records, read through setu/api/inbox.py. One row
 * per notification; the counts are of records, so three unread rows on one
 * Task count once.
 */

export type InboxRecordKind =
  | "task"
  | "milestone"
  | "module"
  | "link"
  | "message"
  | "project"

/** The filter chips: every row, or one type's. */
export type InboxFilter = "all" | "assigned" | "mentions"

export const INBOX_FILTERS: readonly InboxFilter[] = [
  "all",
  "assigned",
  "mentions",
]

export function isInboxFilter(value: string): value is InboxFilter {
  return (INBOX_FILTERS as readonly string[]).includes(value)
}

export interface InboxPerson {
  name: string
  full_name: string | null
  user_image: string | null
}

export interface InboxRecord {
  kind: InboxRecordKind
  name: string
  /** Null once the record is gone: the row shows, without a link. */
  title: string | null
  project: string | null
  project_title: string | null
  /** The Task's status as it is now; tasks and milestones only. */
  status: string | null
}

export interface InboxItem {
  name: string
  /** Frappe's Notification Log type: "Assignment", "Mention", … */
  type: string
  read: boolean
  /** ISO datetime with its offset. */
  creation: string
  /** Frappe's own sentence, translated, as plain text. */
  summary: string
  /** Plain text of a mention, message or reply, when available. */
  excerpt: string | null
  actor: InboxPerson | null
  record: InboxRecord
  /**
   * The Comment a mention was written in, which the record's page scrolls
   * to; null for anything else.
   */
  comment: string | null
}

export interface InboxPage {
  /** Unread first, then newest first. */
  items: InboxItem[]
  has_more: boolean
}

export interface InboxCounts {
  /** Records with anything unread: the sidebar badge, the "All" chip. */
  unread: number
  /** Records with an unread assignment, and with an unread mention. */
  assigned: number
  mentions: number
}

const PAGE_LENGTH = 30

/** setu's realtime event for a read (setu/api/inbox.py INBOX_EVENT). */
const INBOX_EVENT = "envision_inbox"

/** The cached pages of one Inbox view, as useInfiniteQuery keeps them. */
export type InboxPages = InfiniteData<InboxPage, number>

/** The doctype `mark_record_read` takes for a record. */
const RECORD_DOCTYPES: Record<InboxRecordKind, string> = {
  task: "Task",
  milestone: "Task",
  module: "Envision Module",
  link: "Envision Link",
  message: "Board Message",
  project: "Project",
}

/** The key of one Inbox view's pages. */
export function inboxKey({ filter, unreadOnly, project }: InboxView) {
  return queryKeys.inbox.list({ filter, unreadOnly, project })
}

/**
 * The Inbox's rows under the page's filters, a page at a time;
 * `fetchNextPage` is "Load more". The cache keeps how many pages were
 * revealed while the filters stay the same, and a refetch refreshes every
 * one in order, so a record read elsewhere shows as read on whichever page
 * holds it.
 * https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries
 */
export function useInbox(view: InboxView) {
  const { call } = useFrappe()
  const { filter, unreadOnly, project } = view
  return useInfiniteQuery({
    queryKey: inboxKey(view),
    queryFn: ({ pageParam }) =>
      call
        .get<{ message: InboxPage }>("setu.api.inbox.list_inbox", {
          start: pageParam,
          limit: PAGE_LENGTH,
          filter,
          unread_only: unreadOnly ? 1 : 0,
          ...(project ? { project } : {}),
        })
        .then((response) => response.message),
    initialPageParam: 0,
    getNextPageParam: (last, _all, lastStart) =>
      last.has_more ? lastStart + PAGE_LENGTH : undefined,
  })
}

/** Every row a set of pages holds, in order. */
export function inboxItems(pages: readonly InboxPage[] | undefined) {
  return pages?.flatMap((page) => page.items) ?? []
}

/** Whether "Load more" has anything left to show. */
export function inboxHasMore(pages: readonly InboxPage[] | undefined) {
  return pages?.at(-1)?.has_more ?? false
}

/**
 * The pages with one record's rows read, or every row: what `mark_record_read`
 * and `mark_all_read` will have done, shown before the server answers.
 */
export function withRead(
  data: InboxPages | undefined,
  record?: Pick<InboxRecord, "kind" | "name">
): InboxPages | undefined {
  return (
    data && {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        items: page.items.map((item) =>
          !record || sameRecord(item.record, record)
            ? { ...item, read: true }
            : item
        ),
      })),
    }
  )
}

/** A task and a milestone are both Tasks, so either kind names the same one. */
function sameRecord(
  a: Pick<InboxRecord, "kind" | "name">,
  b: Pick<InboxRecord, "kind" | "name">
) {
  return (
    RECORD_DOCTYPES[a.kind] === RECORD_DOCTYPES[b.kind] && a.name === b.name
  )
}

/**
 * Records with unread items: every project's (the sidebar badge) or one
 * Project's (the page's chips, under its project filter).
 */
export function useInboxCounts(project: string | null = null) {
  return useFrappeGetQuery<{ message: InboxCounts }>(
    "setu.api.inbox.inbox_counts",
    project ? { project } : undefined,
    queryKeys.inbox.count(project)
  )
}

/**
 * Refetches every Inbox count on screen, whichever project each is for. The
 * rows are left alone: the Inbox page refreshes its own (useInboxEvents).
 */
export function useRevalidateInboxCounts() {
  const queryClient = useQueryClient()
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.inbox.counts() }),
    [queryClient]
  )
}

/**
 * Calls `refresh` whenever the Inbox may have changed: Frappe's
 * `notification` event, sent to the user after a Notification Log is
 * committed, and setu's `envision_inbox`, sent after a read. Both reach every
 * tab the user has open. Also on reconnect, for anything missed meanwhile.
 * Raw socket listeners, as useActivityRealtime (lib/activity.ts) explains.
 */
export function useInboxEvents(refresh: () => void) {
  const { socket } = useFrappe()
  useEffect(() => {
    if (!socket) return
    socket.on("notification", refresh)
    socket.on(INBOX_EVENT, refresh)
    socket.on("connect", refresh)
    return () => {
      socket.off("notification", refresh)
      socket.off(INBOX_EVENT, refresh)
      socket.off("connect", refresh)
    }
  }, [socket, refresh])
}

/**
 * Marking read, which the server then tells every tab about. Each resolves
 * once the counts on screen have been refreshed; a failure rejects, for the
 * caller to report.
 */
export function useMarkInboxRead() {
  const { call } = useFrappe()
  const revalidateCounts = useRevalidateInboxCounts()
  const markRecordRead = useCallback(
    async (kind: InboxRecordKind, name: string) => {
      await call.post("setu.api.inbox.mark_record_read", {
        document_type: RECORD_DOCTYPES[kind],
        document_name: name,
      })
      await revalidateCounts()
    },
    [call, revalidateCounts]
  )
  /** Every project's unread items, or only `project`'s. */
  const markAllRead = useCallback(
    async (project: string | null) => {
      await call.post(
        "setu.api.inbox.mark_all_read",
        project ? { project } : undefined
      )
      await revalidateCounts()
    },
    [call, revalidateCounts]
  )
  return { markRecordRead, markAllRead }
}

/**
 * Opening a record's page marks the user's Inbox items on it read, as
 * Gameplan's track_visit does. Once per record the page shows; the server
 * does nothing when none are unread. Best effort: a page never fails because
 * its Inbox items could not be marked.
 */
export function useMarkRecordRead(kind: InboxRecordKind, name: string) {
  const { markRecordRead } = useMarkInboxRead()
  useEffect(() => {
    if (!name) return
    markRecordRead(kind, name).catch(() => {})
  }, [markRecordRead, kind, name])
}

/** The URL hash that points a record's page at one of its comments. */
const COMMENT_HASH_PREFIX = "comment-"

export function commentHash(comment: string) {
  return `${COMMENT_HASH_PREFIX}${comment}`
}

/** The comment a URL hash points at, if it points at one. */
export function commentFromHash(hash: string) {
  return hash.startsWith(COMMENT_HASH_PREFIX)
    ? hash.slice(COMMENT_HASH_PREFIX.length) || null
    : null
}

/**
 * Where a row opens: its record's page, or null once the record is gone. A
 * mention opens on the comment it was written in, which the page's comments
 * scroll to (RecordComments).
 */
export function inboxLink(record: InboxRecord, comment: string | null = null) {
  const name = record.project
  if (record.title === null || name === null) return null
  // Scrolling waits for the comments to load, so the router's own hash
  // scroll, which runs before they are there, is turned off.
  const hash = comment
    ? { hash: commentHash(comment), hashScrollIntoView: false }
    : {}
  switch (record.kind) {
    case "task":
      return linkOptions({
        to: "/projects/$name/tasks/$task",
        params: { name, task: record.name },
        ...hash,
      })
    case "milestone":
      return linkOptions({
        to: "/projects/$name/milestones/$milestone",
        params: { name, milestone: record.name },
        ...hash,
      })
    case "module":
      return linkOptions({
        to: "/projects/$name/modules/$module",
        params: { name, module: record.name },
        ...hash,
      })
    case "message":
      return linkOptions({
        to: "/projects/$name/messages/$message",
        params: { name, message: record.name },
        ...hash,
      })
    case "link":
      return linkOptions({
        to: "/projects/$name/links/$link",
        params: { name, link: record.name },
        ...hash,
      })
    case "project":
      return linkOptions({ to: "/projects/$name", params: { name } })
  }
}
