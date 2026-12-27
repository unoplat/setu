import type * as React from "react"
import { ClockIcon } from "lucide-react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useIsMobile } from "@/hooks/use-mobile"
import { isInboxFilter, type InboxCounts, type InboxFilter } from "@/lib/inbox"
import {
  useInboxFilter,
  useInboxProject,
  useInboxUnreadOnly,
  useInboxViewActions,
} from "@/lib/inbox-store"
import { useProjects } from "@/lib/projects"
import { cn } from "@/lib/utils"

// Paper 10c, "Filter Bar": the type chips with their unread counts and
// "Unread only" on the left, the project picker on the right. Each writes
// the page's view (lib/inbox-store.ts), which keys the rows' fetch.
//
// Snoozed (Paper: "snooze-notifications") is a list of its own: every row in
// it returns unread, so "Unread only" is left out there. On a phone the types
// are one segmented control and "Unread only" a switch under it.

/**
 * 10c's pill: outlined and muted, filled with the foreground once
 * pressed. Base UI marks a pressed toggle with aria-pressed and
 * data-pressed, so the pressed look is keyed on aria-pressed.
 */
const CHIP_CLASS =
  "h-7 text-muted-foreground aria-pressed:border-transparent aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background"

/** A quarter of the phone's segmented control, 44px to the finger. */
const SEGMENT_CLASS =
  "relative h-9 min-w-11 flex-auto rounded-lg px-1.5 text-compact text-muted-foreground after:absolute after:inset-x-0 after:-inset-y-1 aria-pressed:text-foreground"

const FILTER_CHIPS: readonly {
  value: InboxFilter
  label: string
  count: Exclude<keyof InboxCounts, "next_return_in">
}[] = [
  { value: "all", label: "All", count: "unread" },
  { value: "assigned", label: "Assigned", count: "assigned" },
  { value: "mentions", label: "Mentions", count: "mentions" },
  { value: "snoozed", label: "Snoozed", count: "snoozed" },
]

export function InboxFilters({
  counts,
  actions,
}: {
  /** Under the project filter: records with anything unread, by type, and
   *  notifications snoozed. */
  counts: InboxCounts | undefined
  /** The list's own actions ("Collapse all"), after the project picker. */
  actions?: React.ReactNode
}) {
  const filter = useInboxFilter()
  const unreadOnly = useInboxUnreadOnly()
  const { filterChosen, unreadOnlyToggled } = useInboxViewActions()
  const mobile = useIsMobile()
  const snoozed = filter === "snoozed"
  const chips = (
    <ToggleGroup
      aria-label="Show"
      variant={mobile ? "default" : "outline"}
      size="sm"
      spacing={mobile ? 0.5 : 1.5}
      value={[filter]}
      onValueChange={(value) => {
        // Pressing the chip that is on asks for none; one stays chosen.
        const next = value[0]
        if (next !== undefined && isInboxFilter(next)) filterChosen(next)
      }}
      className={mobile ? "w-full rounded-xl border bg-card p-1" : undefined}
    >
      {FILTER_CHIPS.map((chip) => (
        <ToggleGroupItem
          key={chip.value}
          value={chip.value}
          className={mobile ? SEGMENT_CLASS : CHIP_CLASS}
        >
          {chip.value === "snoozed" && !mobile ? (
            <ClockIcon aria-hidden="true" className="size-3.5" />
          ) : null}
          {chip.label}
          {/* Four segments only leave room for the count nothing else on a
              phone shows: the tab bar has the unread one. */}
          {mobile && chip.value !== "snoozed" ? null : (
            <ChipCount
              value={counts?.[chip.count]}
              accent={chip.value === "mentions"}
              inverts={!mobile}
            />
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
  if (mobile) {
    return (
      <div className="flex flex-col gap-1">
        {chips}
        <div className="flex min-w-0 items-center justify-between gap-2">
          {snoozed ? (
            <ReturningSoonest />
          ) : (
            <label className="flex min-h-11 shrink-0 items-center gap-2.5 text-sm">
              <Switch
                checked={unreadOnly}
                onCheckedChange={(checked) => unreadOnlyToggled(checked)}
              />
              Unread only
            </label>
          )}
          <div className="flex min-w-0 items-center">
            <ProjectPicker />
            {actions}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {chips}
        {snoozed ? null : (
          <>
            <Separator
              orientation="vertical"
              className="mx-0.5 h-4.5! self-center!"
            />
            <Toggle
              variant="outline"
              size="sm"
              className={CHIP_CLASS}
              pressed={unreadOnly}
              onPressedChange={unreadOnlyToggled}
            >
              Unread only
            </Toggle>
          </>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <ProjectPicker />
        {actions}
      </div>
    </div>
  )
}

/** What the Snoozed list is sorted by. */
export function ReturningSoonest() {
  return (
    <span className="flex min-w-0 items-center gap-2 text-compact font-medium">
      <ClockIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
      Returning soonest
    </span>
  )
}

/**
 * A chip's count of unread records (Snoozed's: of notifications), left out at zero. Mentions' is in the
 * accent colour, as 10c draws it, until its chip is pressed.
 */
function ChipCount({
  value,
  accent,
  inverts,
}: {
  value: number | undefined
  accent: boolean
  /** Whether the chip fills with the foreground once pressed. */
  inverts: boolean
}) {
  if (!value) return null
  return (
    <span
      className={cn(
        "text-meta font-semibold tabular-nums",
        inverts &&
          "group-aria-pressed/toggle:text-background group-aria-pressed/toggle:opacity-60",
        accent ? "text-sidebar-primary" : "text-muted-foreground"
      )}
    >
      {value}
    </span>
  )
}

/** Every project, or one of the open Envision Projects the sidebar lists. */
function ProjectPicker() {
  const project = useInboxProject()
  const { projectChosen } = useInboxViewActions()
  const { data: projects } = useProjects()
  const items = [
    { value: null, label: "All projects" },
    ...(projects ?? []).map((entry) => ({
      value: entry.name,
      label: entry.project_name,
    })),
  ]
  return (
    <Select
      items={items}
      value={project}
      onValueChange={(next) => projectChosen(next)}
    >
      <SelectTrigger
        size="sm"
        aria-label="Project"
        className="h-7 min-w-0 bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground max-md:min-h-11 max-md:max-w-60"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        {items.map((item) => (
          <SelectItem key={item.value ?? ""} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
