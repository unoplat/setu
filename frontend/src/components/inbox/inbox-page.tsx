import { useCallback, useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { FrappeError } from "frappe-react-sdk"
import { CheckCheckIcon } from "lucide-react"
import { toast } from "sonner"

import {
  CollapseAllButton,
  ProjectGroup,
} from "@/components/app-ui/project-group"
import { InboxEmpty, InboxLoadError } from "@/components/inbox/inbox-empty"
import { InboxFilters } from "@/components/inbox/inbox-filters"
import { InboxRow, InboxRowSkeleton } from "@/components/inbox/inbox-row"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  inboxHasMore,
  inboxItems,
  inboxKey,
  useInbox,
  useInboxCounts,
  useInboxEvents,
  useMarkInboxRead,
  withRead,
  type InboxItem,
  type InboxPage as InboxPageData,
  type InboxPages,
  type InboxRecord,
} from "@/lib/inbox"
import {
  useInboxFilter,
  useInboxProject,
  useInboxUnreadOnly,
} from "@/lib/inbox-store"

// Paper 10c: the Inbox, the signed-in user's Notification Log rows on
// Envision records (lib/inbox.ts), one row per notification, grouped under a
// collapsible header for each Project (Paper: Envision-Erpnext, "Project
// groups"), newest first inside each. Paper 10b is its empty state.

const SKELETON_ROWS = [0, 1, 2, 3]

export function InboxPage() {
  const filter = useInboxFilter()
  const unreadOnly = useInboxUnreadOnly()
  const project = useInboxProject()
  const queryClient = useQueryClient()
  const inbox = useInbox({ filter, unreadOnly, project })
  const pages = inbox.data?.pages
  const { error, isLoading, refetch } = inbox
  const { data: counts } = useInboxCounts(project)
  const { markRecordRead, markAllRead } = useMarkInboxRead()

  // A new notification, or a read in another tab, refreshes every page shown.
  const refresh = useCallback(() => {
    void refetch()
  }, [refetch])
  useInboxEvents(refresh)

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

  const filtered = filter !== "all" || unreadOnly || project !== null
  const groups = useMemo(
    () => (pages ? groupByProject(inboxItems(pages)) : []),
    [pages]
  )
  // 10b: with nothing at all to show, the page is only its heading and the
  // empty state.
  const caughtUp = pages !== undefined && groups.length === 0 && !filtered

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
      </header>
      <main className="flex-1 overflow-y-auto px-6 pt-12 pb-16 max-md:px-4 max-md:pt-6 max-md:pb-8">
        <div className="mx-auto flex w-full max-w-190 flex-col gap-8 max-md:gap-5">
          <div className="flex items-end justify-between gap-4 max-md:items-start max-md:gap-2">
            <div className="flex min-w-0 flex-col gap-1.5 max-md:gap-1">
              <h1 className="text-3xl/9 font-semibold tracking-tight max-md:text-2xl/8">
                Inbox
              </h1>
              <p className="text-sm text-muted-foreground max-md:text-compact">
                Assignments and mentions across your projects.
              </p>
            </div>
            {caughtUp ? null : (
              <MarkAllReadButton
                disabled={!counts || counts.message.unread === 0}
                onClick={() => void markRead()}
              />
            )}
          </div>
          {caughtUp ? null : (
            <InboxFilters
              counts={counts?.message}
              actions={
                <CollapseAllButton
                  list="inbox"
                  projects={groups.map((group) => group.project ?? "")}
                />
              }
            />
          )}
          <InboxBody
            groups={groups}
            pages={pages}
            error={error}
            loading={isLoading}
            filtered={filtered}
            loadingMore={inbox.isFetchingNextPage}
            onRetry={refresh}
            onLoadMore={() => void inbox.fetchNextPage()}
            onMarkRead={(record) => void markRead(record)}
          />
        </div>
      </main>
    </>
  )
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
 * the order of their newest row; rows on no Project go last.
 */
function groupByProject(items: readonly InboxItem[]): InboxGroup[] {
  const sorted = [...items].sort((a, b) => b.creation.localeCompare(a.creation))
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
  groups,
  pages,
  error,
  loading,
  filtered,
  loadingMore,
  onRetry,
  onLoadMore,
  onMarkRead,
}: {
  groups: readonly InboxGroup[]
  pages: InboxPageData[] | undefined
  error: FrappeError | null
  loading: boolean
  filtered: boolean
  loadingMore: boolean
  onRetry: () => void
  onLoadMore: () => void
  onMarkRead: (record: InboxRecord) => void
}) {
  const mobile = useIsMobile()
  if (!pages) {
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
  if (!groups.length) return <InboxEmpty filtered={filtered} />
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <ProjectGroup
          key={group.project ?? ""}
          list="inbox"
          project={group.project}
          title={group.title}
          count={group.items.length}
          summary={
            group.unread ? (
              <span className="font-medium text-sidebar-primary">
                {group.unread} new
              </span>
            ) : null
          }
        >
          <div role="list" className="flex flex-col gap-1 pt-1">
            {group.items.map((item) => (
              <InboxRow
                key={item.name}
                item={item}
                mobile={mobile}
                onMarkRead={onMarkRead}
              />
            ))}
          </div>
        </ProjectGroup>
      ))}
      {inboxHasMore(pages) ? (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/**
 * "Mark all read" beside the heading; on a phone the icon alone, at the
 * touch size, named for screen readers and in a tooltip, so it never wraps
 * under the description.
 */
function MarkAllReadButton({
  disabled,
  onClick,
}: {
  disabled: boolean
  onClick: () => void
}) {
  const isMobile = useIsMobile()
  if (isMobile) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-touch"
              aria-label="Mark all read"
              disabled={disabled}
              onClick={onClick}
              className="shrink-0"
            />
          }
        >
          <CheckCheckIcon />
        </TooltipTrigger>
        <TooltipContent>Mark all read</TooltipContent>
      </Tooltip>
    )
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={onClick}
      className="shrink-0"
    >
      <CheckCheckIcon />
      Mark all read
    </Button>
  )
}
