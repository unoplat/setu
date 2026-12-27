import * as React from "react"
import {
  ArrowLeftIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  ClockIcon,
  GlobeIcon,
  PencilIcon,
  SunIcon,
  SunriseIcon,
  XIcon,
} from "lucide-react"
import { addDays, format, isSameYear, startOfDay } from "date-fns"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { isPending, type InboxItem } from "@/lib/inbox"
import {
  atTime,
  clockLabel,
  findTime,
  MAX_SNOOZE_DAYS,
  shortTimeZoneLabel,
  snoozePresets,
  timeKey,
  timeKeyLabel,
  timeOptions,
  timeZoneLabel,
  type SnoozePresetId,
} from "@/lib/snooze"
import { cn } from "@/lib/utils"

// Paper "snooze-notifications": when a notification returns. A menu of times
// under the row's Snooze or Reschedule button, a bottom sheet on a phone, and
// behind "Pick date and time" a calendar and a time.
//
// One picker for the page, not one per row: the row it opened from leaves the
// list as soon as a time is picked, and may leave while it is open, which
// closes it.

export interface SnoozeTarget {
  item: InboxItem
  /** The button it opened from. */
  anchor: HTMLElement
}

type Step = "presets" | "custom"

const PRESET_ICONS: Record<SnoozePresetId, React.ReactNode> = {
  hour: <ClockIcon />,
  today: <SunIcon />,
  tomorrow: <SunriseIcon />,
  monday: <CalendarDaysIcon />,
}

export function SnoozePicker({
  target,
  open,
  mobile,
  onOpenChange,
  onPick,
  finalFocus,
}: {
  /** Kept after closing, so the picker keeps its content as it leaves. */
  target: SnoozeTarget | null
  open: boolean
  mobile: boolean
  onOpenChange: (open: boolean) => void
  onPick: (item: InboxItem, until: Date) => void
  /** Where the keyboard goes once it closes. */
  finalFocus: () => HTMLElement | null
}) {
  const anchor = target?.anchor
  const position = React.useMemo(
    () => (anchor ? lastingAnchor(anchor) : null),
    [anchor]
  )
  // The row can go while this is open: its snooze is over, another tab read or
  // snoozed it, the layout changed. Nothing is left to point at, and what is
  // offered may no longer apply.
  React.useEffect(() => {
    if (!open || !anchor) return
    const observer = new MutationObserver(() => {
      if (!anchor.isConnected) onOpenChange(false)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [open, anchor, onOpenChange])
  if (!target || !anchor) return null
  const { item } = target
  const pick = (until: Date) => onPick(item, until)
  const title = item.record.title ?? "Deleted item"
  const close = () => onOpenChange(false)
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
        <DrawerContent initialFocus={false} finalFocus={finalFocus}>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-2 pb-safe-bottom">
            <SnoozeSteps
              item={item}
              mobile
              onPick={pick}
              onClose={close}
              heading={(text) => <DrawerTitle>{text}</DrawerTitle>}
              description={
                <DrawerDescription className="mb-2 line-clamp-2 text-wrap">
                  {title}
                </DrawerDescription>
              }
            />
          </div>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // The button closes it itself; closing here first would have its
        // click open it again.
        if (
          details.reason === "outside-press" &&
          details.event.target instanceof Node &&
          anchor.contains(details.event.target)
        ) {
          return
        }
        onOpenChange(next)
      }}
    >
      <PopoverContent
        align="end"
        sideOffset={8}
        anchor={position}
        finalFocus={finalFocus}
        className="w-80 gap-0 p-4"
      >
        <SnoozeSteps
          item={item}
          mobile={false}
          onPick={pick}
          onClose={close}
          heading={(text) => (
            <PopoverTitle className="text-sm font-semibold">
              {text}
            </PopoverTitle>
          )}
        />
      </PopoverContent>
    </Popover>
  )
}

/**
 * The button, and where it last was once it is gone: its row can leave the list
 * while the popover is open or still fading out, which would otherwise send it
 * to the corner of the window.
 */
function lastingAnchor(button: HTMLElement) {
  let rect = button.getBoundingClientRect()
  return {
    contextElement: button,
    getBoundingClientRect: () => {
      if (button.isConnected) rect = button.getBoundingClientRect()
      return rect
    },
  }
}

/** Mounted with the popup, so it starts at the presets each time it opens. */
function SnoozeSteps({
  item,
  mobile,
  heading,
  description,
  onPick,
  onClose,
}: {
  item: InboxItem
  mobile: boolean
  heading: (text: string) => React.ReactNode
  description?: React.ReactNode
  onPick: (until: Date) => void
  onClose: () => void
}) {
  const [step, setStep] = React.useState<Step>("presets")
  // Back from the calendar, the keyboard is on the row that led there.
  const [returned, setReturned] = React.useState(false)
  if (step === "custom") {
    return (
      <CustomTime
        item={item}
        mobile={mobile}
        heading={heading}
        onBack={() => {
          setReturned(true)
          setStep("presets")
        }}
        onClose={onClose}
        onPick={onPick}
      />
    )
  }
  return (
    <Presets
      mobile={mobile}
      heading={heading}
      description={description}
      focusCustom={returned}
      onCustom={() => setStep("custom")}
      onClose={onClose}
      onPick={onPick}
    />
  )
}

/** The time now, a minute at most behind, so no offered time goes past. */
function useNow(): Date {
  const [now, setNow] = React.useState(() => new Date())
  React.useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function Presets({
  mobile,
  heading,
  description,
  focusCustom,
  onCustom,
  onClose,
  onPick,
}: {
  mobile: boolean
  heading: (text: string) => React.ReactNode
  description?: React.ReactNode
  focusCustom: boolean
  onCustom: () => void
  onClose: () => void
  onPick: (until: Date) => void
}) {
  const now = useNow()
  const row = cn(
    "w-full justify-start gap-2.5 rounded-lg font-medium",
    mobile ? "h-14 px-1 text-base" : "h-10 px-2.5"
  )
  return (
    <div className={cn("flex flex-col", !mobile && "-mx-2.5 -my-2")}>
      <div
        className={cn(
          "flex items-center justify-between gap-2",
          mobile ? "min-h-11" : "min-h-9 px-2.5"
        )}
      >
        {heading("Snooze until")}
        {mobile ? (
          <CloseButton mobile onClose={onClose} />
        ) : (
          <span className="text-xs text-muted-foreground">
            {shortTimeZoneLabel(now)}
          </span>
        )}
      </div>
      {description}
      {snoozePresets(now).map((preset) => (
        <Button
          key={preset.id}
          type="button"
          variant="ghost"
          className={row}
          onClick={() => onPick(preset.until)}
        >
          <span className="text-muted-foreground">
            {PRESET_ICONS[preset.id]}
          </span>
          {preset.label}
          <span className="ms-auto text-compact font-normal text-muted-foreground">
            {preset.hint}
          </span>
        </Button>
      ))}
      <Separator className="my-1.5" />
      <Button
        type="button"
        variant="ghost"
        className={row}
        autoFocus={focusCustom}
        onClick={onCustom}
      >
        <PencilIcon className="text-muted-foreground" />
        Pick date and time
        <ChevronRightIcon className="ms-auto text-muted-foreground rtl:rotate-180" />
      </Button>
      {mobile ? <ZoneLine at={now} className="py-3" /> : null}
    </div>
  )
}

function CustomTime({
  item,
  mobile,
  heading,
  onBack,
  onClose,
  onPick,
}: {
  item: InboxItem
  mobile: boolean
  heading: (text: string) => React.ReactNode
  onBack: () => void
  onClose: () => void
  onPick: (until: Date) => void
}) {
  const now = useNow()
  // A snoozed row starts from its own time, any other from tomorrow at 9.
  const [initial] = React.useState(() => {
    return isPending(item) && item.snoozed_until
      ? new Date(item.snoozed_until)
      : atTime(addDays(new Date(), 1), 9)
  })
  const [day, setDay] = React.useState(() => startOfDay(initial))
  // Kept as the day changes, also through one that does not have it.
  const [time, setTime] = React.useState(() => timeKey(initial))
  const options = React.useMemo(
    () => timeOptions(day, format(initial, "HH:mm")),
    [day, initial]
  )
  const timeLabelId = React.useId()
  const problemId = React.useId()

  // The button that led here is gone, and the popup takes the keyboard back
  // for it in the next frame, so the picked day is focused in the one after.
  const calendarRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() =>
        calendarRef.current
          ?.querySelector<HTMLElement>("[data-selected-single=true]")
          ?.focus()
      )
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  const chosen = findTime(options, time)
  const until = chosen?.at
  const problem = !until
    ? `The clocks go forward on ${format(day, "MMM d")}, so there is no ${timeKeyLabel(time)}. Pick another time.`
    : until <= now
      ? "That time has passed. Pick a later one."
      : null
  const today = startOfDay(now)
  const lastDay = addDays(today, MAX_SNOOZE_DAYS)
  const label =
    until &&
    `${format(until, isSameYear(until, now) ? "MMM d" : "MMM d, y")}, ${clockLabel(until)}`
  return (
    <form
      noValidate
      className={cn("flex flex-col gap-3", mobile && "pb-3")}
      onSubmit={(event) => {
        event.preventDefault()
        // Portals bubble here too; and time may have passed since the render.
        if (until && until > new Date()) onPick(until)
      }}
    >
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size={mobile ? "icon-touch" : "icon-sm"}
          aria-label="Back"
          className="-ms-2"
          onClick={onBack}
        >
          <ArrowLeftIcon className="rtl:rotate-180" />
        </Button>
        {heading("Pick date and time")}
        <CloseButton mobile={mobile} onClose={onClose} className="ms-auto" />
      </div>
      <div ref={calendarRef}>
        <Calendar
          mode="single"
          required
          weekStartsOn={1}
          selected={day}
          onSelect={setDay}
          defaultMonth={day}
          startMonth={today}
          endMonth={lastDay}
          disabled={{ before: today, after: lastDay }}
          className={cn(
            "w-full bg-transparent p-0",
            mobile && "calendar-touch"
          )}
          classNames={{
            root: "w-full",
            month_caption: "flex h-(--cell-size) items-center px-1",
            nav: "absolute end-0 top-0 z-10 flex items-center gap-1",
            today:
              "rounded-(--cell-radius) font-semibold text-sidebar-primary inset-ring inset-ring-sidebar-primary/60 data-[selected=true]:text-inherit",
          }}
        />
      </div>
      <Separator />
      <div className="flex items-center gap-2.5">
        <ClockIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span id={timeLabelId} className="text-sm">
          Time
        </span>
        {/* One per day: a Select whose value leaves its items goes back to the
            value it began with, and a skipped hour must not turn into another
            unasked. */}
        <Select
          key={day.getTime()}
          items={options.map(({ key, label }) => ({ value: key, label }))}
          value={chosen?.key ?? null}
          onValueChange={(next) => {
            if (next !== null) setTime(next)
          }}
        >
          <SelectTrigger
            aria-labelledby={timeLabelId}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? problemId : undefined}
            className={cn("ms-auto tabular-nums", mobile && "h-11!")}
          >
            <SelectValue placeholder="Pick a time" />
          </SelectTrigger>
          <SelectContent
            align="end"
            alignItemWithTrigger={false}
            className="max-h-64"
          >
            {options.map((option) => (
              <SelectItem
                key={option.key}
                value={option.key}
                className={mobile ? "min-h-11" : undefined}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <ZoneLine at={until ?? day} />
      <p
        id={problemId}
        role="status"
        className={problem ? "text-compact text-destructive" : "sr-only"}
      >
        {problem}
      </p>
      <Button
        type="submit"
        size={mobile ? "touch" : "default"}
        disabled={problem !== null}
        className="w-full"
      >
        {label ? `Snooze until ${label}` : "Snooze"}
      </Button>
    </form>
  )
}

/** The user's time zone, so it is plain which clock the times are on. */
function ZoneLine({ at, className }: { at: Date; className?: string }) {
  return (
    <p
      className={cn(
        "flex items-center gap-2.5 text-xs text-muted-foreground",
        className
      )}
    >
      <GlobeIcon aria-hidden="true" className="size-4 shrink-0" />
      {timeZoneLabel(at)}
    </p>
  )
}

function CloseButton({
  mobile,
  onClose,
  className,
}: {
  mobile: boolean
  onClose: () => void
  className?: string
}) {
  return (
    <Button
      type="button"
      variant={mobile ? "secondary" : "ghost"}
      size={mobile ? "icon-touch" : "icon-sm"}
      aria-label="Close"
      className={cn("shrink-0", !mobile && "-me-2", className)}
      onClick={onClose}
    >
      <XIcon />
    </Button>
  )
}
