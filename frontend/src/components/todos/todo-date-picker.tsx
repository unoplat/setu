import * as React from "react"
import { addDays, nextMonday, parseISO } from "date-fns"
import type { DateRange } from "react-day-picker"

import { fromIsoDay, toIsoDay } from "@/components/milestones/form"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { formatWeekdayDay } from "@/lib/todos"
import { cn } from "@/lib/utils"

type DateSlot = "start" | "end"

/**
 * Range date picker shared by the Quick Add bar and the Todo detail panel.
 *
 * Picking a single day sets only `end_date` (no start date); picking a second
 * day in the same opening extends it into a `start_date → end_date` range.
 * Clicking either Start or End header card targets that bound directly, while
 * preserving the server rule that `start_date` always requires `end_date >= start_date`.
 */
export function TodoDateRangePicker({
  startDate,
  endDate,
  onChange,
  trigger,
  initialSlot = "end",
  align = "start",
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  /** "YYYY-MM-DD", or "". */
  startDate: string
  /** "YYYY-MM-DD", or "". */
  endDate: string
  onChange: (next: { start_date: string; end_date: string }) => void
  /** Trigger element rendered via Base UI's `render` prop. */
  trigger: React.ReactElement
  /** Which header box starts highlighted when the popover opens. */
  initialSlot?: DateSlot
  align?: "start" | "center" | "end"
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false)
  const open = controlledOpen ?? uncontrolledOpen

  const [activeSlot, setActiveSlot] = React.useState<DateSlot>(initialSlot)
  const [sessionFirst, setSessionFirst] = React.useState<string | null>(null)
  const [month, setMonth] = React.useState<Date>(
    () => fromIsoDay(startDate || endDate) ?? new Date()
  )

  function setOpen(next: boolean) {
    if (next) {
      setActiveSlot(initialSlot)
      setSessionFirst(null)
      setMonth(fromIsoDay(startDate || endDate) ?? new Date())
    }
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next)
    }
    controlledOnOpenChange?.(next)
  }

  const selected = React.useMemo<DateRange | undefined>(() => {
    if (startDate && endDate) {
      return { from: parseISO(startDate), to: parseISO(endDate) }
    }
    if (endDate) {
      const day = parseISO(endDate)
      return { from: day, to: day }
    }
    return undefined
  }, [startDate, endDate])

  function handleDayClick(day: Date) {
    const iso = toIsoDay(day)

    if (activeSlot === "start") {
      if (endDate && iso < endDate) {
        onChange({ start_date: iso, end_date: endDate })
        setSessionFirst(null)
        setActiveSlot("end")
        return
      }
      if (endDate && iso === endDate) {
        onChange({ start_date: "", end_date: iso })
        setSessionFirst(null)
        setActiveSlot("end")
        return
      }
      // No end date yet, or clicked past end: start fresh with single end date
      // so the next click can complete the range without breaking start <= end.
      onChange({ start_date: "", end_date: iso })
      setSessionFirst(iso)
      setActiveSlot("end")
      return
    }

    // Active slot is "end".
    if (sessionFirst) {
      if (iso === sessionFirst) {
        onChange({ start_date: "", end_date: iso })
      } else if (iso > sessionFirst) {
        onChange({ start_date: sessionFirst, end_date: iso })
      } else {
        onChange({ start_date: iso, end_date: sessionFirst })
      }
      setSessionFirst(null)
      return
    }

    if (startDate && initialSlot === "end" && iso >= startDate) {
      if (iso === startDate) {
        onChange({ start_date: "", end_date: iso })
      } else {
        onChange({ start_date: startDate, end_date: iso })
      }
      return
    }

    // Single click sets just the end date; a second click in the same opening
    // extends it into a range.
    onChange({ start_date: "", end_date: iso })
    setSessionFirst(iso)
  }

  function applyShortcut(iso: string) {
    onChange({ start_date: "", end_date: iso })
    setSessionFirst(null)
    setOpen(false)
  }

  function handleClear() {
    onChange({ start_date: "", end_date: "" })
    setSessionFirst(null)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align={align} className="w-fit">
        <div
          className="flex flex-col gap-3"
          onKeyDown={(event) => {
            if (event.key === "Escape") event.stopPropagation()
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveSlot("start")
                setSessionFirst(null)
              }}
              className={cn(
                "flex flex-col items-start rounded-xl border bg-background px-3 py-2 text-start transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
                activeSlot === "start"
                  ? "border-primary ring-2 ring-primary/15"
                  : "border-border hover:border-foreground/20"
              )}
            >
              <span className="text-meta text-muted-foreground">Start</span>
              <span
                className={cn(
                  "text-compact font-medium",
                  startDate ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {startDate ? formatWeekdayDay(startDate) : "Optional"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSlot("end")
                setSessionFirst(null)
              }}
              className={cn(
                "flex flex-col items-start rounded-xl border bg-background px-3 py-2 text-start transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
                activeSlot === "end"
                  ? "border-primary ring-2 ring-primary/15"
                  : "border-border hover:border-foreground/20"
              )}
            >
              <span className="text-meta text-muted-foreground">End</span>
              <span
                className={cn(
                  "text-compact font-medium",
                  endDate ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {endDate ? formatWeekdayDay(endDate) : "No date"}
              </span>
            </button>
          </div>

          <Calendar
            mode="range"
            weekStartsOn={1}
            month={month}
            onMonthChange={setMonth}
            selected={selected}
            onDayClick={handleDayClick}
          />

          <div className="flex items-center gap-1.5 border-t pt-3">
            <button
              type="button"
              onClick={() => applyShortcut(toIsoDay(new Date()))}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-muted"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => applyShortcut(toIsoDay(addDays(new Date(), 1)))}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-muted"
            >
              Tomorrow
            </button>
            <button
              type="button"
              onClick={() => applyShortcut(toIsoDay(nextMonday(new Date())))}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-muted"
            >
              Next week
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={!startDate && !endDate}
              className="ms-auto rounded-full px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
