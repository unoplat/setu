import { Link } from "@tanstack/react-router"
import {
  AlarmClockIcon,
  CalendarDaysIcon,
  CheckIcon,
  ClockIcon,
  Undo2Icon,
  UserIcon,
} from "lucide-react"

import { RelativeTime } from "@/components/relative-time"
import { TaskStatusIcon } from "@/components/tasks/task-status-badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemMedia } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { initials } from "@/lib/assignees"
import {
  inboxLink,
  isPending,
  type InboxItem,
  type InboxPerson,
  type InboxRecord,
  type InboxRecordKind,
} from "@/lib/inbox"
import { snoozeTimeLabel } from "@/lib/snooze"
import { boardColumnOf } from "@/lib/tasks"
import { cn } from "@/lib/utils"

// Paper 10c, "Record Row", as "snooze-notifications" redraws it, one row per
// notification: the unread dot's slot, the actor's avatar, the record's title
// with the notification's type, Frappe's sentence, a mention's excerpt and the
// record's meta, then the time, which Snooze and Read replace while the row is
// in use. A snoozed row has its return time there, with Reschedule and
// Unsnooze. On phones the actor and time lead, and the actions are always
// shown under the text.
//
// The record's title is the row's link, stretched over the whole row by its
// ::after, so the row opens the record wherever it is clicked. The actions sit
// above that overlay as the link's siblings, never inside it, and stay in the
// tab order: hidden until the row is hovered or either is focused, shown
// always on touch screens.

/** Marks a row, for the page to move the keyboard on to the next one. */
export const INBOX_ROW_ATTRIBUTE = "data-inbox-row"

export interface InboxRowActions {
  /** Marks every row of the item's record read, but for snoozed ones. */
  onMarkRead: (record: InboxRecord) => void
  /** Opens or closes the times to snooze until, from the button pressed. */
  onSnooze: (item: InboxItem, anchor: HTMLElement) => void
  onUnsnooze: (item: InboxItem, button: HTMLElement) => void
}

const KIND_LABELS: Record<InboxRecordKind, string> = {
  task: "Task",
  milestone: "Milestone",
  module: "Module",
  link: "Link",
  message: "Message",
  project: "Project",
}

export function InboxRow({
  item,
  mobile,
  snoozing,
  ...actions
}: {
  item: InboxItem
  mobile: boolean
  /** Whether the times to snooze until are open from this row. */
  snoozing: boolean
} & InboxRowActions) {
  const { record, read } = item
  const pending = isPending(item)
  // Waiting to return, a row is neither read nor unread.
  const quiet = read || pending
  const link = inboxLink(record, item.comment)
  const type =
    record.kind === "message" && item.type === "Alert"
      ? item.comment
        ? "Reply"
        : "Message"
      : item.type
  const title =
    record.title === null ? (
      <span className="truncate text-subtitle text-muted-foreground">
        Deleted item
      </span>
    ) : (
      <RecordTitle read={read && !pending} title={record.title} link={link} />
    )
  const excerpt =
    item.excerpt === null ? null : (
      <blockquote
        className={cn(
          "line-clamp-2 border-s-2 border-border py-0.5 ps-2.5 text-compact max-md:line-clamp-3 max-md:text-sm max-md:wrap-anywhere",
          read ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {item.excerpt}
      </blockquote>
    )
  const className = cn(
    "relative flex-nowrap items-start rounded-none border-0 border-b border-border has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50 has-[a:focus-visible]:ring-inset",
    !quiet && "bg-sidebar-primary/6",
    link && (quiet ? "hover:bg-muted/50" : "hover:bg-sidebar-primary/12"),
    snoozing && (quiet ? "bg-muted/50" : "bg-sidebar-primary/12")
  )
  const row = { [INBOX_ROW_ATTRIBUTE]: "" }
  const buttons = (
    <RowActions
      item={item}
      mobile={mobile}
      snoozing={snoozing}
      pending={pending}
      {...actions}
    />
  )
  if (mobile) {
    const mention = item.type === "Mention"
    const actor = item.actor?.full_name || item.actor?.name
    return (
      <Item
        role="listitem"
        {...row}
        className={cn(className, "gap-3 px-4 pt-3.5 pb-1")}
      >
        <ActorAvatar person={item.actor} read={quiet} />
        <ItemContent className="min-w-0 gap-1">
          <div className="flex min-w-0 items-center gap-1.5 text-compact">
            {actor ? (
              <span className="truncate font-semibold">{actor}</span>
            ) : null}
            <span className="shrink-0 text-muted-foreground">
              {mention && actor ? "mentioned you" : type}
            </span>
            {pending ? null : (
              <span className="ms-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                <RelativeTime value={item.activity_at} />
                {read ? null : <UnreadDot />}
              </span>
            )}
          </div>
          {title}
          {mention && actor ? null : (
            <p className="text-sm wrap-anywhere text-muted-foreground">
              {item.summary}
            </p>
          )}
          {excerpt}
          {pending ? <ReturnTime item={item} /> : null}
          <RecordMeta
            record={record}
            returned={item.returned}
            pending={pending}
          />
          <div className="relative z-10 -ms-3 flex w-fit items-center">
            {buttons}
          </div>
        </ItemContent>
      </Item>
    )
  }
  return (
    <Item
      role="listitem"
      {...row}
      className={cn(className, "gap-3 px-4 py-3.5")}
    >
      <ItemMedia className="gap-3">
        <span className="flex h-8 w-2 shrink-0 items-center justify-center">
          {quiet ? null : <UnreadDot />}
        </span>
        <ActorAvatar person={item.actor} read={quiet} />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          {title}
          <TypeTag type={type} read={quiet} />
        </div>
        <p className="truncate text-compact text-muted-foreground">
          {item.summary}
        </p>
        {excerpt}
        <RecordMeta
          record={record}
          returned={item.returned}
          pending={pending}
        />
      </ItemContent>
      {pending ? (
        <ItemActions className="shrink-0 flex-col items-end gap-1">
          <ReturnTime item={item} />
          <div className="relative z-10 -me-2.5 flex items-center">
            {buttons}
          </div>
        </ItemActions>
      ) : (
        // The time and the actions share one cell, so nothing moves as one
        // gives way to the other. Touch screens show both.
        <ItemActions className="grid shrink-0 justify-items-end gap-1 [&>*]:col-start-1 pointer-fine:[&>*]:row-start-1">
          <span
            className={cn(
              "text-xs/6 whitespace-nowrap text-muted-foreground pointer-fine:group-focus-within/item:opacity-0 pointer-fine:group-hover/item:opacity-0",
              snoozing && "pointer-fine:opacity-0"
            )}
          >
            <RelativeTime value={item.activity_at} />
          </span>
          <div
            className={cn(
              "relative z-10 -me-2.5 flex items-center gap-1 pointer-fine:opacity-0 pointer-fine:group-focus-within/item:opacity-100 pointer-fine:group-hover/item:opacity-100",
              snoozing && "pointer-fine:opacity-100"
            )}
          >
            {buttons}
          </div>
        </ItemActions>
      )}
    </Item>
  )
}

function UnreadDot() {
  return (
    <span className="size-2 shrink-0 rounded-full bg-sidebar-primary">
      <span className="sr-only">Unread</span>
    </span>
  )
}

/** Snooze and Read; on a snoozed row, Reschedule and Unsnooze. */
function RowActions({
  item,
  mobile,
  snoozing,
  pending,
  onMarkRead,
  onSnooze,
  onUnsnooze,
}: {
  item: InboxItem
  mobile: boolean
  snoozing: boolean
  pending: boolean
} & InboxRowActions) {
  const title = item.record.title ?? "deleted item"
  const common = {
    type: "button",
    variant: "ghost",
    size: mobile ? "touch" : "sm",
  } as const
  const icon = mobile || !pending
  return (
    <>
      <Button
        {...common}
        aria-label={`${pending ? "Reschedule" : "Snooze"} ${title}`}
        aria-haspopup="dialog"
        aria-expanded={snoozing}
        className={cn(
          mobile && "px-3",
          "aria-expanded:bg-sidebar-primary/20 aria-expanded:text-sidebar-primary"
        )}
        onClick={(event) => onSnooze(item, event.currentTarget)}
      >
        {icon ? pending ? <CalendarDaysIcon /> : <ClockIcon /> : null}
        {pending ? "Reschedule" : "Snooze"}
      </Button>
      {pending ? (
        <Button
          {...common}
          aria-label={`Unsnooze ${title}`}
          className={mobile ? "px-3" : undefined}
          onClick={(event) => onUnsnooze(item, event.currentTarget)}
        >
          {icon ? <Undo2Icon /> : null}
          Unsnooze
        </Button>
      ) : item.read ? null : (
        <Button
          {...common}
          aria-label={`Mark ${title} as read`}
          className={mobile ? "px-3" : undefined}
          onClick={() => onMarkRead(item.record)}
        >
          <CheckIcon />
          Read
        </Button>
      )}
    </>
  )
}

/** When a snoozed row returns. */
function ReturnTime({ item }: { item: InboxItem }) {
  if (!item.snoozed_until) return null
  return (
    <span className="flex items-center gap-1.5 text-compact font-medium whitespace-nowrap text-sidebar-primary">
      <ClockIcon aria-hidden="true" className="size-3.5" />
      <span className="sr-only">Returns </span>
      <time dateTime={item.snoozed_until}>
        {snoozeTimeLabel(new Date(item.snoozed_until))}
      </time>
    </span>
  )
}

/** The headline, as the row's link when the record can still be opened. */
function RecordTitle({
  title,
  read,
  link,
}: {
  title: string
  read: boolean
  link: ReturnType<typeof inboxLink>
}) {
  const className = cn(
    "text-subtitle max-md:wrap-anywhere max-md:text-foreground md:truncate",
    read
      ? "font-medium md:text-muted-foreground"
      : "font-semibold text-foreground"
  )
  if (!link) return <span className={className}>{title}</span>
  return (
    <Link
      {...link}
      className={cn(
        className,
        "outline-none after:absolute after:inset-0 after:rounded-lg"
      )}
    >
      {title}
    </Link>
  )
}

/** 10c's 32px avatar: the person's picture, or their initials. */
function ActorAvatar({
  person,
  read,
}: {
  person: InboxPerson | null
  read: boolean
}) {
  return (
    <Avatar>
      {person?.user_image ? (
        <AvatarImage src={person.user_image} alt="" />
      ) : null}
      <AvatarFallback
        className={cn(
          "text-meta font-semibold",
          read ? "text-muted-foreground" : "bg-input text-foreground"
        )}
      >
        {person ? (
          initials({ ...person, full_name: person.full_name ?? "" })
        ) : (
          <UserIcon className="size-4" />
        )}
      </AvatarFallback>
    </Avatar>
  )
}

/** "Assignment", "@ you" for a mention, otherwise Frappe's own type. */
function TypeTag({ type, read }: { type: string; read: boolean }) {
  const mention = type === "Mention"
  return (
    <Badge
      variant="secondary"
      className={cn(
        "rounded-md px-1.5 text-meta font-semibold",
        mention && !read
          ? "bg-sidebar-primary/18 text-sidebar-primary"
          : "text-muted-foreground"
      )}
    >
      {mention ? "@ you" : type}
    </Badge>
  )
}

/**
 * The Task's or milestone's Status with its Board icon, then the record's
 * kind, as "Open · Task". The Project is the group the row sits under; a
 * snoozed row is in no group, so it is named here. A row that returned says so.
 */
function RecordMeta({
  record,
  returned,
  pending,
}: {
  record: InboxRecord
  returned: boolean
  pending: boolean
}) {
  const status =
    record.kind === "task" || record.kind === "milestone" ? record.status : null
  const column = status ? boardColumnOf(status) : undefined
  const parts = [
    status,
    KIND_LABELS[record.kind],
    pending ? (record.project_title ?? record.project) : null,
  ].filter((part): part is string => Boolean(part))
  return (
    <div className="flex min-w-0 items-center gap-1.5 pt-0.5 text-compact text-muted-foreground">
      {column ? <TaskStatusIcon column={column} className="size-3.5" /> : null}
      <span className="max-md:wrap-anywhere md:truncate">
        {parts.join(" · ")}
      </span>
      {returned ? (
        <span className="flex shrink-0 items-center gap-1.5 font-medium text-sidebar-primary">
          <AlarmClockIcon aria-hidden="true" className="size-3.5" />
          Back from snooze
        </span>
      ) : null}
    </div>
  )
}

/** A row's outline while the first page loads. */
export function InboxRowSkeleton() {
  return (
    <div className="flex items-start gap-3 border-b px-4 py-3.5">
      <span className="w-2 shrink-0 max-md:hidden" />
      <Skeleton className="size-8 shrink-0" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <Skeleton className="ms-auto h-4 w-14 shrink-0 max-md:hidden" />
    </div>
  )
}
