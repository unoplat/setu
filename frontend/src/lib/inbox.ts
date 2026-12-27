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

/** The filter chips: every row, one type's, or those snoozed for later. */
export type InboxFilter = "all" | "assigned" | "mentions" | "snoozed"

export const INBOX_FILTERS: readonly InboxFilter[] = [
  "all",
  "assigned",
  "mentions",
  "snoozed",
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
  /** False too for a row back from a snooze, until it is read here. */
  read: boolean
  /** ISO datetime with its offset. */
  creation: string
  /** When a snoozed row returns, or returned; null when it is not snoozed. */
  snoozed_until: string | null
  /** Whether that time has come: the row is back in the Inbox. */
  returned: boolean
  /** What rows are sorted by: when it returned, otherwise its creation. */
  activity_at: string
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
  /** Unread first, then newest first; snoozed rows by soonest return. */
  items: InboxItem[]
  has_more: boolean
}

export interface InboxCounts {
  /** Records with anything unread: the sidebar badge, the "All" chip. */
  unread: number
  /** Records with an unread assignment, and with an unread mention. */
  assigned: number
  mentions: number
  /** Notifications snoozed for later (rows, not records). */
  snoozed: number
  /** Seconds until the next of them returns; null with none. */
  next_return_in: number | null
}

/** What a snooze, reschedule, unsnooze or undo left. */
export interface InboxSnooze {
  notification: string
  /** False when there was nothing to do, or another tab got there first. */
  changed: boolean
  snoozed_until: string | null
  /** Whether that time has come, as an item's. */
  returned: boolean
  /** Undoes this change, for a few minutes; null when there is nothing to. */
  undo: string | null
}

const PAGE_LENGTH = 30

/** setu's realtime event for a read or a snooze (setu/api/inbox.py INBOX_EVENT). */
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
  const snoozed = filter === "snoozed"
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
    // Only what is shown: the cached pages stay as long as the server sent
    // them, which the next page is counted from.
    select: useCallback((data: InboxPages) => onSide(data, snoozed), [snoozed]),
  })
}

/** Whether a row is snoozed for later, rather than in the Inbox. */
export function isPending(item: InboxItem) {
  return item.snoozed_until !== null && !item.returned
}

/** The pages without the rows a snooze has moved out of them (withSnooze). */
function onSide(data: InboxPages, snoozed: boolean): InboxPages {
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.filter((item) => isPending(item) === snoozed),
    })),
  }
}

/**
 * Every row a set of pages holds, in order. Each once: a row that returned
 * between two page reads pushes another onto the next page as well.
 */
export function inboxItems(pages: readonly InboxPage[] | undefined) {
  const items = new Map<string, InboxItem>()
  for (const page of pages ?? []) {
    for (const item of page.items) {
      if (!items.has(item.name)) items.set(item.name, item)
    }
  }
  return [...items.values()]
}

/** Whether "Load more" has anything left to show. */
export function inboxHasMore(pages: readonly InboxPage[] | undefined) {
  return pages?.at(-1)?.has_more ?? false
}

/**
 * The pages with one record's rows read, or every row: what `mark_record_read`
 * and `mark_all_read` will have done, shown before the server answers. A row
 * back from a snooze is no longer one, and goes back to its own time; one
 * snoozed for later is left alone.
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
          !isPending(item) && (!record || sameRecord(item.record, record))
            ? {
                ...item,
                read: true,
                snoozed_until: null,
                returned: false,
                activity_at: item.creation,
              }
            : item
        ),
      })),
    }
  )
}

/**
 * The pages with one row as a snooze, unsnooze or undo left it. A row that
 * changed sides is then hidden by useInbox, whatever becomes of the refetch
 * that will take it out: marking another row read cancels one under way.
 */
function withSnooze(
  data: InboxPages | undefined,
  { notification, snoozed_until, returned }: InboxSnooze
): InboxPages | undefined {
  return (
    data && {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        items: page.items.map((item) =>
          item.name === notification
            ? {
                ...item,
                read: item.read && !returned,
                snoozed_until,
                returned,
                activity_at:
                  returned && snoozed_until ? snoozed_until : item.creation,
              }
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
 * rows are left alone: useInboxLive refreshes those.
 */
export function useRevalidateInboxCounts() {
  const queryClient = useQueryClient()
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.inbox.counts() }),
    [queryClient]
  )
}

/** Refetches every Inbox list and count on screen, and marks the rest stale. */
export function useRevalidateInbox() {
  const queryClient = useQueryClient()
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.inbox.all }),
    [queryClient]
  )
}

/** Past the return itself, so the server has it back when asked. */
const RETURN_SLACK_MS = 500

/** Timers sleep with the computer; short steps catch up soon after it wakes. */
const MAX_TIMER_MS = 5 * 60_000

/**
 * Keeps every Inbox list and count live. Mounted once, in the sidebar, so the
 * badge follows wherever the user is.
 *
 * Refetches on each Inbox event (useInboxEvents), and when the next snoozed
 * notification is due: the server decides what is back by its own clock and
 * sends nothing then. The counts say in how many seconds that is, which is
 * measured from when they arrived, so a wrong clock here does not matter. A
 * return missed while the page was suspended is caught up by the refetch on
 * focus and on reconnect.
 */
export function useInboxLive() {
  const revalidate = useRevalidateInbox()
  const refresh = useCallback(() => void revalidate(), [revalidate])
  useInboxEvents(refresh)

  const { data, dataUpdatedAt } = useInboxCounts()
  const nextReturnIn = data?.message.next_return_in ?? null
  useEffect(() => {
    if (nextReturnIn === null) return
    const due = dataUpdatedAt + nextReturnIn * 1000 + RETURN_SLACK_MS
    let timer: ReturnType<typeof setTimeout>
    const wait = () => {
      const left = due - Date.now()
      if (left <= 0) refresh()
      else timer = setTimeout(wait, Math.min(left, MAX_TIMER_MS))
    }
    // Never at once: a count already past due when it is mounted is being
    // refetched as it is.
    timer = setTimeout(wait, RETURN_SLACK_MS)
    return () => clearTimeout(timer)
  }, [nextReturnIn, dataUpdatedAt, refresh])
}

/**
 * Calls `refresh` whenever the Inbox may have changed: Frappe's
 * `notification` event, sent to the user after a Notification Log is
 * committed, and setu's `envision_inbox`, sent after a read or a snooze. Both
 * reach every tab the user has open. Also on reconnect, for anything missed
 * meanwhile. Raw socket listeners, as useActivityRealtime (lib/activity.ts) explains.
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
 * Snoozing one notification, bringing it back early, and undoing either. The
 * server tells every tab about each, and the lists here show it at once. A
 * failure rejects, for the caller to report; the caller refreshes the lists
 * too, once it has shown the result.
 */
export function useSnoozeInbox() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const revalidate = useRevalidateInbox()
  const post = useCallback(
    async (method: string, params: Record<string, string>) => {
      const { message } = await call.post<{ message: InboxSnooze }>(
        `setu.api.inbox.${method}`,
        params
      )
      queryClient.setQueriesData<InboxPages>(
        { queryKey: queryKeys.inbox.lists() },
        (current) => withSnooze(current, message)
      )
      return message
    },
    [call, queryClient]
  )
  /** Snoozes, or moves a snoozed one to another time. */
  const snooze = useCallback(
    (notification: string, until: Date) =>
      post("snooze_notification", {
        notification,
        until: until.toISOString(),
      }),
    [post]
  )
  const unsnooze = useCallback(
    (notification: string) => post("unsnooze_notification", { notification }),
    [post]
  )
  /** Puts it back as it was, unless it changed since the change `token` names. */
  const undo = useCallback(
    async (notification: string, token: string) => {
      const { changed } = await post("undo_snooze", {
        notification,
        undo: token,
      })
      await revalidate()
      return changed
    },
    [post, revalidate]
  )
  return { snooze, unsnooze, undo, revalidate }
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
