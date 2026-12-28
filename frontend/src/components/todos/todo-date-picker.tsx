import * as React from "react"
import {
  addDays,
  differenceInCalendarDays,
  nextMonday,
  parseISO,
} from "date-fns"
import type { DateRange } from "react-day-picker"

import {
  TodoDateSlotButton,
  TodoRangeCalendar,
} from "@/components/app-ui/todo-controls"
import { fromIsoDay, toIsoDay } from "@/components/milestones/form"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useIsMobile } from "@/hooks/use-mobile"
import { formatShortDay } from "@/lib/milestones"
import { formatCompactRange, formatWeekdayDay } from "@/lib/todos"

type DateSlot = "start" | "end"

function formatConfirmLabel(
  draftStart: string,
  draftEnd: string,
  hadDates: boolean
): string {
  if (!draftEnd) {
    return hadDates ? "Clear dates" : "Done"
  }
  if (draftStart && draftStart !== draftEnd) {
    return `Set ${formatCompactRange(draftStart, draftEnd)}`
  }
  const days = differenceInCalendarDays(parseISO(draftEnd), new Date())
  if (days === 0) return "Set Today"
  if (days === 1) return "Set Tomorrow"
  return `Set ${formatShortDay(draftEnd)}`
}

/**
 * Range date picker shared by Quick Add, the mobile New todo drawer, and the
 * Todo detail view.
 *
 * Renders inside a Popover on desktop and a bottom Drawer on phones. Picking a
 * single day sets only `end_date`; picking a second day in the same opening
 * extends it into a `start_date → end_date` range. Clicking Start or End
 * targets that bound directly while keeping `end_date >= start_date`.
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
  /** Which header tile starts highlighted when the picker opens. */
  initialSlot?: DateSlot
  align?: "start" | "center" | "end"
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const isMobile = useIsMobile()
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false)
  const open = controlledOpen ?? uncontrolledOpen

  const [activeSlot, setActiveSlot] = React.useState<DateSlot>(initialSlot)
  const [sessionFirst, setSessionFirst] = React.useState<string | null>(null)
  const [month, setMonth] = React.useState<Date>(
    () => fromIsoDay(startDate || endDate) ?? new Date()
  )
  // On phones the drawer stages edits until the user taps "Set <range>".
  const [draftStart, setDraftStart] = React.useState(startDate)
  const [draftEnd, setDraftEnd] = React.useState(endDate)

  const currentStart = isMobile ? draftStart : startDate
  const currentEnd = isMobile ? draftEnd : endDate

  function setOpen(next: boolean) {
    if (next) {
      setActiveSlot(initialSlot)
      setSessionFirst(null)
      setDraftStart(startDate)
      setDraftEnd(endDate)
      setMonth(fromIsoDay(startDate || endDate) ?? new Date())
    }
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next)
    }
    controlledOnOpenChange?.(next)
  }

  function updateRange(next: { start_date: string; end_date: string }) {
    if (isMobile) {
      setDraftStart(next.start_date)
      setDraftEnd(next.end_date)
    } else {
      onChange(next)
    }
  }

  const selected = React.useMemo<DateRange | undefined>(() => {
    if (currentStart && currentEnd) {
      return { from: parseISO(currentStart), to: parseISO(currentEnd) }
    }
    if (currentEnd) {
      const day = parseISO(currentEnd)
      return { from: day, to: day }
    }
    return undefined
  }, [currentStart, currentEnd])

  function handleDayClick(day: Date) {
    const iso = toIsoDay(day)

    if (activeSlot === "start") {
      if (currentEnd && iso < currentEnd) {
        updateRange({ start_date: iso, end_date: currentEnd })
        setSessionFirst(null)
        setActiveSlot("end")
        return
      }
      if (currentEnd && iso === currentEnd) {
        updateRange({ start_date: "", end_date: iso })
        setSessionFirst(null)
        setActiveSlot("end")
        return
      }
      updateRange({ start_date: "", end_date: iso })
      setSessionFirst(iso)
      setActiveSlot("end")
      return
    }

    if (sessionFirst) {
      if (iso === sessionFirst) {
        updateRange({ start_date: "", end_date: iso })
      } else if (iso > sessionFirst) {
        updateRange({ start_date: sessionFirst, end_date: iso })
      } else {
        updateRange({ start_date: iso, end_date: sessionFirst })
      }
      setSessionFirst(null)
      return
    }

    if (currentStart && iso >= currentStart) {
      if (iso === currentStart) {
        updateRange({ start_date: "", end_date: iso })
      } else {
        updateRange({ start_date: currentStart, end_date: iso })
      }
      return
    }

    updateRange({ start_date: "", end_date: iso })
    setSessionFirst(iso)
  }

  function applyShortcut(iso: string) {
    setSessionFirst(null)
    setMonth(parseISO(iso))
    if (isMobile) {
      setDraftStart("")
      setDraftEnd(iso)
    } else {
      onChange({ start_date: "", end_date: iso })
      setOpen(false)
    }
  }

  function handleClear() {
    setSessionFirst(null)
    setDraftStart("")
    setDraftEnd("")
    onChange({ start_date: "", end_date: "" })
    setOpen(false)
  }

  function handleConfirm() {
    onChange({ start_date: draftStart, end_date: draftEnd })
    setOpen(false)
  }

  const slotTiles = (
    <div className="grid grid-cols-2 gap-2">
      <TodoDateSlotButton
        label="Start"
        value={currentStart ? formatWeekdayDay(currentStart) : "Optional"}
        hasValue={Boolean(currentStart)}
        active={activeSlot === "start"}
        onClick={() => {
          setActiveSlot("start")
          setSessionFirst(null)
        }}
      />
      <TodoDateSlotButton
        label="End"
        value={currentEnd ? formatWeekdayDay(currentEnd) : "No date"}
        hasValue={Boolean(currentEnd)}
        active={activeSlot === "end"}
        onClick={() => {
          setActiveSlot("end")
          setSessionFirst(null)
        }}
      />
    </div>
  )

  const shortcutSize = isMobile ? "touch-compact" : "xs"
  // Phones share one row, so the calendar is not pushed down.
  const shortcutClass = isMobile ? "flex-1" : undefined
  const shortcutButtons = (
    <>
      <Button
        type="button"
        variant="secondary"
        size={shortcutSize}
        className={shortcutClass}
        onClick={() => applyShortcut(toIsoDay(new Date()))}
      >
        Today
      </Button>
      <Button
        type="button"
        variant="secondary"
        size={shortcutSize}
        className={shortcutClass}
        onClick={() => applyShortcut(toIsoDay(addDays(new Date(), 1)))}
      >
        Tomorrow
      </Button>
      <Button
        type="button"
        variant="secondary"
        size={shortcutSize}
        className={shortcutClass}
        onClick={() => applyShortcut(toIsoDay(nextMonday(new Date())))}
      >
        Next week
      </Button>
    </>
  )

  if (isMobile) {
    const confirmLabel = formatConfirmLabel(
      draftStart,
      draftEnd,
      Boolean(startDate || endDate)
    )
    return (
      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        <DrawerTrigger render={trigger} />
        <DrawerContent>
          <div className="flex shrink-0 items-center justify-between px-5 pt-2 pb-3">
            <DrawerTitle>Dates</DrawerTitle>
            <Button
              type="button"
              variant="ghost"
              size="touch"
              onClick={handleClear}
              disabled={!draftStart && !draftEnd && !startDate && !endDate}
            >
              Clear
            </Button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 pb-4">
            {slotTiles}
            <div className="flex flex-wrap items-center gap-2">
              {shortcutButtons}
            </div>
            <TodoRangeCalendar
              mobile
              mode="range"
              weekStartsOn={1}
              month={month}
              onMonthChange={setMonth}
              selected={selected}
              onSelect={(_, day) => handleDayClick(day)}
            />
          </div>
          <div className="mt-auto pt-2 pb-safe-bottom">
            <DrawerFooter>
              <Button
                type="button"
                size="touch"
                className="w-full"
                onClick={handleConfirm}
              >
                {confirmLabel}
              </Button>
            </DrawerFooter>
          </div>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align={align}
        className="w-fit"
        onKeyDown={(event) => {
          // Stopping the key keeps page shortcuts from also acting on it, but
          // it then never reaches the popover's own listener, so close here.
          if (event.key !== "Escape") return
          event.stopPropagation()
          setOpen(false)
        }}
      >
        <div className="flex flex-col gap-3">
          {slotTiles}

          <TodoRangeCalendar
            mode="range"
            weekStartsOn={1}
            month={month}
            onMonthChange={setMonth}
            selected={selected}
            onSelect={(_, day) => handleDayClick(day)}
          />

          <div className="flex items-center gap-1.5 border-t pt-3">
            {shortcutButtons}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleClear}
              disabled={!startDate && !endDate}
              className="ms-auto"
            >
              Clear
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
