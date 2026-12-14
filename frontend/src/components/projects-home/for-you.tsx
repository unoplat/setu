import { Link } from "@tanstack/react-router"
import { BellIcon, ChevronRightIcon, CircleCheckIcon } from "lucide-react"

import { HotkeyHint } from "@/components/hotkey-hint"
import { Skeleton } from "@/components/ui/skeleton"
import { useInbox, useInboxCounts, type InboxItem } from "@/lib/inbox"
import { groupTodos, useTodos } from "@/lib/todos"

/**
 * "For you" (Paper: C1b · Home — All projects, top right): the Inbox and My
 * todos in two cards side by side, each with what is newest or next and the
 * way there. No heading of its own; the cards' titles say what they are.
 */
export function ForYou() {
  return (
    <section aria-label="For you" className="flex gap-3 max-md:gap-2.5">
      <InboxCard />
      <TodosCard />
    </section>
  )
}

function ForYouCard({
  icon,
  title,
  aside,
  children,
  footer,
}: {
  icon: React.ReactNode
  title: string
  aside: React.ReactNode
  children: React.ReactNode
  footer: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 grow basis-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground max-md:gap-2.5 max-md:p-3.5">
      <div className="flex min-h-5 flex-wrap items-center gap-2 max-md:gap-1.5 [&>svg]:size-4 [&>svg]:shrink-0">
        {icon}
        <h3 className="grow text-subtitle font-semibold whitespace-nowrap">
          {title}
        </h3>
        {aside}
      </div>
      <div className="flex min-h-9 grow flex-col gap-0.5 max-md:min-h-13">
        {children}
      </div>
      <div className="flex items-center justify-between gap-2">{footer}</div>
    </div>
  )
}

function CardLink({
  to,
  children,
}: {
  to: "/inbox" | "/todos"
  children: string
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-1 rounded-sm text-compact font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:-my-3.5 max-md:py-3.5 dark:text-sidebar-primary"
    >
      {children}
      <ChevronRightIcon aria-hidden="true" className="size-3.5 md:hidden" />
    </Link>
  )
}

function InboxCard() {
  const { data: counts } = useInboxCounts()
  const unread = useInbox({ filter: "all", unreadOnly: true, project: null })
  const newest = unread.data?.pages[0]?.items[0]
  const loading = unread.isLoading
  const unreadCount = counts?.message.unread ?? 0
  return (
    <ForYouCard
      icon={<BellIcon />}
      title="Inbox"
      aside={
        unreadCount ? (
          <span className="shrink-0 rounded-full bg-sidebar-primary px-1.75 py-px text-xs font-semibold text-sidebar-primary-foreground tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
            <span className="max-[380px]:sr-only"> new</span>
            <span className="sr-only"> unread</span>
          </span>
        ) : null
      }
      footer={
        <>
          <CardLink to="/inbox">Open Inbox</CardLink>
          <HotkeyHint command="nav.inbox" />
        </>
      }
    >
      {loading ? (
        <CardTextSkeleton />
      ) : newest ? (
        <>
          <p className="text-compact text-foreground max-md:line-clamp-2 max-md:wrap-anywhere md:truncate">
            <NewestSummary item={newest} />
          </p>
          <p className="truncate text-xs text-muted-foreground max-md:line-clamp-2 max-md:whitespace-normal">
            {inboxDetail(newest, counts?.message)}
          </p>
        </>
      ) : (
        <p className="text-compact text-muted-foreground">
          You&apos;re all caught up.
        </p>
      )}
    </ForYouCard>
  )
}

function NewestSummary({ item }: { item: InboxItem }) {
  const actor = item.actor?.full_name || item.actor?.name
  if (!actor) return <>{item.summary}</>
  const verb =
    item.type === "Mention"
      ? "mentioned you"
      : item.type === "Assignment"
        ? "assigned you"
        : null
  if (!verb) return <>{item.summary}</>
  return (
    <>
      <span className="font-semibold">{actor}</span> {verb}
    </>
  )
}

/** "on ENV-212 · plus 2 assignments": the record, then what else is unread. */
function inboxDetail(
  item: InboxItem,
  counts: { unread: number; assigned: number; mentions: number } | undefined
): string {
  const parts = [`on ${item.record.title ?? item.record.name}`]
  if (counts) {
    const isMention = item.type === "Mention"
    const mentions = counts.mentions - (isMention ? 1 : 0)
    const assigned = counts.assigned - (item.type === "Assignment" ? 1 : 0)
    const more: string[] = []
    if (mentions > 0)
      more.push(`${mentions} ${mentions === 1 ? "mention" : "mentions"}`)
    if (assigned > 0)
      more.push(`${assigned} ${assigned === 1 ? "assignment" : "assignments"}`)
    if (more.length) parts.push(`plus ${more.join(" and ")}`)
  }
  return parts.join(" · ")
}

function TodosCard() {
  const { data: todos, isLoading } = useTodos()
  const grouped = todos ? groupTodos(todos) : null
  const next = grouped
    ? (grouped.overdue[0] ?? grouped.today[0] ?? grouped.upcoming[0])
    : undefined
  const counts = grouped?.counts
  return (
    <ForYouCard
      icon={<CircleCheckIcon />}
      title="My todos"
      aside={
        counts?.overdue ? (
          <span className="shrink-0 text-xs font-medium whitespace-nowrap text-destructive">
            {counts.overdue} overdue
          </span>
        ) : counts?.today ? (
          <span className="shrink-0 text-xs font-medium whitespace-nowrap text-warning">
            {counts.today}
            <span className="max-md:hidden"> due</span> today
          </span>
        ) : null
      }
      footer={
        <>
          <CardLink to="/todos">Open todos</CardLink>
          <HotkeyHint command="nav.todos" />
        </>
      }
    >
      {isLoading ? (
        <CardTextSkeleton />
      ) : next && counts ? (
        <>
          <p className="truncate text-compact text-foreground max-md:line-clamp-2 max-md:whitespace-normal">
            {next.title}
          </p>
          <p className="text-xs text-muted-foreground">
            Next of {counts.open} open {counts.open === 1 ? "todo" : "todos"}
          </p>
        </>
      ) : (
        <p className="text-compact text-muted-foreground">No open todos.</p>
      )}
    </ForYouCard>
  )
}

function CardTextSkeleton() {
  return (
    <span aria-hidden="true" className="flex flex-col gap-1.5">
      <Skeleton className="h-3.5 w-36 max-w-full" />
      <Skeleton className="h-3 w-24 max-w-full" />
    </span>
  )
}
