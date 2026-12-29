import { useCallback, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { FrappeError } from "frappe-react-sdk"
import { CheckCheckIcon } from "lucide-react"
import { toast } from "sonner"

import {
  CollapseAllButton,
  ProjectGroup,
} from "@/components/app-ui/project-group"
import {
  InboxEmpty,
  InboxLoadError,
  InboxSnoozedEmpty,
} from "@/components/inbox/inbox-empty"
import {
  InboxFilters,
  ReturningSoonest,
} from "@/components/inbox/inbox-filters"
import {
  INBOX_ROW_ATTRIBUTE,
  InboxRow,
  InboxRowSkeleton,
  type InboxRowActions,
} from "@/components/inbox/inbox-row"
import {
  SnoozePicker,
  type SnoozeTarget,
} from "@/components/inbox/snooze-picker"
import { useSnoozeActions } from "@/components/inbox/use-snooze-actions"
import { PushPrompt } from "@/components/push/push-prompt"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useIsMobile } from "@/hooks/use-mobile"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  inboxHasMore,
  inboxItems,
  inboxKey,
  useInbox,
  useInboxCounts,
  useMarkInboxRead,
  withRead,
  type InboxItem,
  type InboxPages,
  type InboxRecord,
} from "@/lib/inbox"
import {
  useInboxFilter,
  useInboxProject,
  useInboxUnreadOnly,
  useInboxViewActions,
} from "@/lib/inbox-store"

// Paper 10c: the Inbox, the signed-in user's Notification Log rows on
// Envision records (lib/inbox.ts), one row per notification, grouped under a
// collapsible header for each Project (Paper: Envision-Erpnext, "Project
// groups"), newest first inside each. Paper 10b is its empty state. The
// Snoozed filter (Paper: "snooze-notifications") lists the rows waiting to
// return instead, one list in the order they do.

const SKELETON_ROWS = [0, 1, 2, 3]

export function InboxPage() {
  const filter = useInboxFilter()
  const snoozed = filter === "snoozed"
  // Kept for the other filters: every snoozed row returns unread.
  const unreadOnly = useInboxUnreadOnly() && !snoozed
  const { filterChosen } = useInboxViewActions()
  const mobile = useIsMobile()
  const project = useInboxProject()
  const queryClient = useQueryClient()
  const inbox = useInbox({ filter, unreadOnly, project })
  const pages = inbox.data?.pages
  const { error, isLoading, refetch } = inbox
  const { data: counts } = useInboxCounts(project)
  const { markRecordRead, markAllRead } = useMarkInboxRead()

  // A new notification, a read in another tab or a snooze that is over
  // refreshes every page shown (useInboxLive, in the app shell).

  const { leaving, snoozeItem, unsnoozeItem } = useSnoozeActions()
  const listRef = useRef<HTMLDivElement>(null)
  const [picker, setPicker] = useState<SnoozeTarget | null>(null)
  const [picking, setPicking] = useState(false)
  // Where the keyboard goes when the picker closes, if not back to its button.
  const focusNext = useRef<HTMLElement | null>(null)

  const openPicker = useCallback(
    (item: InboxItem, anchor: HTMLElement) => {
      if (picking && picker?.anchor === anchor) {
        setPicking(false)
        return
      }
      focusNext.current = null
      setPicker({ item, anchor })
      setPicking(true)
    },
    [picking, picker]
  )
  const pickSnooze = useCallback(
    (item: InboxItem, until: Date) => {
      // A rescheduled row stays, and its button with it.
      focusNext.current = snoozed
        ? null
        : nextRowFocus(listRef.current, picker?.anchor)
      setPicking(false)
      snoozeItem(item, until)
    },
    [snoozed, picker, snoozeItem]
  )
  const unsnooze = useCallback(
    (item: InboxItem, button: HTMLElement) => {
      nextRowFocus(listRef.current, button)?.focus()
      unsnoozeItem(item)
    },
    [unsnoozeItem]
  )

  /**
   * Shows the record's rows, or every row, read at once; the server's answer
   * then refreshes the pages, and a failure refetches them as they are (a
   * refetch rather than a snapshot, so a read marked meanwhile is kept).
   * "Mark all read" keeps to the project picked, as the rows on screen do.
   */
  const markRead = useCallback(
    async (record?: InboxRecord) => {
      const key = inboxKey({ filter, unreadOnly, project })
      // A refetch in flight would land over the rows shown read.
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<InboxPages>(key, (current) =>
        withRead(current, record)
      )
      try {
        await (record
          ? markRecordRead(record.kind, record.name)
          : markAllRead(project))
      } catch (failure) {
        toast.error(
          record
            ? `“${record.title ?? "Deleted item"}” could not be marked read`
            : "Your inbox could not be marked read",
          { description: frappeErrorMessage(failure as FrappeError) }
        )
      } finally {
        void queryClient.invalidateQueries({ queryKey: key })
      }
    },
    [queryClient, markRecordRead, markAllRead, filter, unreadOnly, project]
  )

  const items = useMemo(
    () =>
      pages &&
      inboxItems(pages).filter(
        (item) => leaving.get(item.name) !== (snoozed ? "snoozed" : "active")
      ),
    [pages, leaving, snoozed]
  )
  const filtered = filter !== "all" || unreadOnly || project !== null
  const groups = useMemo(
    () => (items && !snoozed ? groupByProject(items) : []),
    [items, snoozed]
  )
  // 10b: with nothing at all to show, the page is only its heading and the
  // empty state. The filters stay while anything is snoozed, or on its way.
  const caughtUp =
    items?.length === 0 &&
    !filtered &&
    leaving.size === 0 &&
    !counts?.message.snoozed
  const markAllButton =
    caughtUp || snoozed ? null : (
      <MarkAllReadButton
        mobile={mobile}
        disabled={!counts || counts.message.unread === 0}
        onClick={() => void markRead()}
      />
    )

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4">
        <SidebarTrigger className="max-md:relative max-md:after:absolute max-md:after:size-11" />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbPage>Inbox</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        {mobile && markAllButton ? (
          <div className="ms-auto">{markAllButton}</div>
        ) : null}
      </header>
      <main className="flex-1 overflow-y-auto px-6 pt-12 pb-16 max-md:px-4 max-md:pt-3 max-md:pb-8">
        <div className="mx-auto flex w-full max-w-236 flex-col gap-6 max-md:gap-2">
          {/* On a phone the header has the title and the page starts at its
              filters. */}
          <div className="flex items-end justify-between gap-4 max-md:sr-only">
            <div className="flex min-w-0 flex-col gap-1.5">
              <h1 className="text-3xl/9 font-semibold tracking-tight">Inbox</h1>
              <p className="text-sm text-muted-foreground">
                {snoozed
                  ? "Snoozed notifications return here as unread when they’re due."
                  : "Assignments and mentions across your projects."}
              </p>
            </div>
            {mobile ? null : markAllButton}
          </div>
          <PushPrompt onClosed={() => listRef.current?.focus()} />
          {caughtUp ? null : (
            <InboxFilters
              counts={counts?.message}
              actions={
                snoozed ? null : (
                  <CollapseAllButton
                    list="inbox"
                    projects={groups.map((group) => group.project ?? "")}
                  />
                )
              }
            />
          )}
          {/* Takes the keyboard when the last row leaves. */}
          <div
            ref={listRef}
            tabIndex={-1}
            role="group"
            aria-label="Notifications"
            className="outline-none"
          >
            <InboxBody
              items={items}
              groups={groups}
              snoozedCount={snoozed ? (counts?.message.snoozed ?? null) : null}
              snoozed={snoozed}
              error={error}
              loading={isLoading}
              empty={
                snoozed ? (
                  <InboxSnoozedEmpty
                    inProject={project !== null}
                    onBack={() => filterChosen("all")}
                  />
                ) : (
                  <InboxEmpty filtered={filtered} />
                )
              }
              mobile={mobile}
              hasMore={inboxHasMore(pages)}
              loadingMore={inbox.isFetchingNextPage}
              // Loading more would cancel a refresh under way, and count its
              // rows from a list that has changed.
              refreshing={inbox.isFetching}
              onRetry={() => void refetch()}
              onLoadMore={() => void inbox.fetchNextPage()}
              snoozingItem={picking ? (picker?.item.name ?? null) : null}
              onMarkRead={(record) => void markRead(record)}
              onSnooze={openPicker}
              onUnsnooze={unsnooze}
            />
          </div>
        </div>
      </main>
      <SnoozePicker
        target={picker}
        open={picking}
        mobile={mobile}
        onOpenChange={setPicking}
        onPick={pickSnooze}
        finalFocus={() =>
          focusNext.current ??
          (picker?.anchor.isConnected ? picker.anchor : listRef.current)
        }
      />
    </>
  )
}

/**
 * What to focus once the row `from` is in leaves the list: the row after it,
 * or before the last one, by its title; the list itself with no other.
 */
function nextRowFocus(
  list: HTMLElement | null,
  from: HTMLElement | undefined
): HTMLElement | null {
  if (!list || !from) return list
  const rows = [
    ...list.querySelectorAll<HTMLElement>(`[${INBOX_ROW_ATTRIBUTE}]`),
  ]
  const index = rows.findIndex((row) => row.contains(from))
  const next = rows[index + 1] ?? rows[index - 1]
  return next?.querySelector<HTMLElement>("a[href], button") ?? list
}

/** One Project's loaded rows, newest first; `project` null for none. */
interface InboxGroup {
  project: string | null
  title: string
  items: InboxItem[]
  unread: number
}

/**
 * The loaded rows by Project, newest first in each: the server sends them
 * unread first, which the groups' "N new" now says instead. Projects come in
 * the order of their newest row; rows on no Project go last. A row back from
 * a snooze counts from its return.
 */
function groupByProject(items: readonly InboxItem[]): InboxGroup[] {
  const sorted = [...items].sort(
    (a, b) => Date.parse(b.activity_at) - Date.parse(a.activity_at)
  )
  const groups = new Map<string, InboxGroup>()
  for (const item of sorted) {
    const { project, project_title } = item.record
    const key = project ?? ""
    let group = groups.get(key)
    if (!group) {
      group = {
        project,
        title: project ? (project_title ?? project) : "No project",
        items: [],
        unread: 0,
      }
      groups.set(key, group)
    }
    group.items.push(item)
    if (!item.read) group.unread += 1
  }
  return [...groups.values()].sort(
    (a, b) => Number(a.project === null) - Number(b.project === null)
  )
}

/**
 * The rows, or what stands in for them: skeletons while the first page loads,
 * the error when it fails, the empty state when nothing matches. The rows
 * loaded so far are grouped by Project, so "Load more" can grow a group or
 * add one; "Collapse all" sits with the filters.
 */
function InboxBody({
  items,
  groups,
  snoozed,
  snoozedCount,
  error,
  loading,
  empty,
  mobile,
  hasMore,
  loadingMore,
  refreshing,
  onRetry,
  onLoadMore,
  snoozingItem,
  ...actions
}: {
  /** The rows shown; undefined until the first page is in. */
  items: readonly InboxItem[] | undefined
  groups: readonly InboxGroup[]
  /** Whether these are the snoozed rows, in one list rather than groups. */
  snoozed: boolean
  /** How many are snoozed in all, loaded or not; null until known. */
  snoozedCount: number | null
  error: FrappeError | null
  loading: boolean
  empty: React.ReactNode
  mobile: boolean
  hasMore: boolean
  loadingMore: boolean
  refreshing: boolean
  onRetry: () => void
  onLoadMore: () => void
  /** The row the times to snooze until are open from. */
  snoozingItem: string | null
} & InboxRowActions) {
  if (!items) {
    // A retry after a failure shows the skeletons again until it answers.
    return error && !loading ? (
      <InboxLoadError message={frappeErrorMessage(error)} onRetry={onRetry} />
    ) : (
      <div aria-busy="true" aria-label="Loading inbox">
        {SKELETON_ROWS.map((row) => (
          <InboxRowSkeleton key={row} />
        ))}
      </div>
    )
  }
  if (!items.length && !hasMore) return empty
  const rows = (list: readonly InboxItem[]) => (
    <div role="list" className="flex flex-col">
      {list.map((item) => (
        <InboxRow
          key={item.name}
          item={item}
          mobile={mobile}
          snoozing={snoozingItem === item.name}
          {...actions}
        />
      ))}
    </div>
  )
  return (
    // On a phone the rows run edge to edge.
    <div className="flex flex-col max-md:-mx-4 max-md:border-t">
      {snoozed ? (
        <>
          {mobile ? null : (
            <div className="flex min-h-10.5 items-center justify-between gap-3 rounded-lg bg-muted/50 px-4">
              <ReturningSoonest />
              {snoozedCount ? (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {snoozedCount}{" "}
                  {snoozedCount === 1 ? "notification" : "notifications"}
                </span>
              ) : null}
            </div>
          )}
          {rows(items)}
        </>
      ) : (
        groups.map((group) => (
          <ProjectGroup
            key={group.project ?? ""}
            list="inbox"
            project={group.project}
            title={group.title}
            count={group.items.length}
            flush
            summary={
              group.unread ? (
                <span className="font-medium text-sidebar-primary">
                  {group.unread} new
                </span>
              ) : null
            }
          >
            {rows(group.items)}
          </ProjectGroup>
        ))
      )}
      {hasMore ? (
        <div className="flex justify-center pt-5">
          <Button
            type="button"
            variant="outline"
            size={mobile ? "touch" : "sm"}
            disabled={refreshing}
            onClick={onLoadMore}
          >
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** "Mark all read" beside the heading; on a phone, in the page's header. */
function MarkAllReadButton({
  mobile,
  disabled,
  onClick,
}: {
  mobile: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant={mobile ? "text" : "outline"}
      size={mobile ? "touch" : "default"}
      disabled={disabled}
      onClick={onClick}
      className={mobile ? "-me-4" : "shrink-0"}
    >
      <CheckCheckIcon />
      Mark all read
    </Button>
  )
}
