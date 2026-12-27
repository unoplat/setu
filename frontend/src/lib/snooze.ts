import {
  addDays,
  addHours,
  format,
  isAfter,
  isSameYear,
  isToday,
  isTomorrow,
  nextMonday,
  set,
  startOfDay,
} from "date-fns"

/**
 * The times the Inbox offers to snooze a notification until, in the browser's
 * own time zone. The server takes the exact instant (setu/api/inbox.py), so
 * "9 AM" is 9 AM where the user is, whatever the site's zone.
 */

export type SnoozePresetId = "hour" | "today" | "tomorrow" | "monday"

export interface SnoozePreset {
  id: SnoozePresetId
  label: string
  until: Date
  /** The time beside the label, with its day where the label has none. */
  hint: string
}

/** How far the calendar goes; the server allows a day more, for the time. */
export const MAX_SNOOZE_DAYS = 90

const MORNING_HOUR = 9
const AFTERNOON_HOUR = 16

/** The step of the time list. */
const TIME_STEP_MINUTES = 15

const MINUTE_MS = 60_000

export function atTime(day: Date, hours: number, minutes = 0): Date {
  return set(startOfDay(day), { hours, minutes })
}

/** "Later today" is left out once it is past. */
export function snoozePresets(now: Date): SnoozePreset[] {
  const hour = addHours(now, 1)
  const today = atTime(now, AFTERNOON_HOUR)
  const tomorrow = atTime(addDays(now, 1), MORNING_HOUR)
  const monday = atTime(nextMonday(now), MORNING_HOUR)
  const presets: SnoozePreset[] = [
    { id: "hour", label: "In 1 hour", until: hour, hint: clockLabel(hour) },
    {
      id: "today",
      label: "Later today",
      until: today,
      hint: clockLabel(today),
    },
    {
      id: "tomorrow",
      label: "Tomorrow",
      until: tomorrow,
      hint: clockLabel(tomorrow),
    },
    {
      id: "monday",
      label: "Next Monday",
      until: monday,
      hint: format(monday, "MMM d, p"),
    },
  ]
  return presets.filter(({ until }) => isAfter(until, now))
}

/** "Today, 4:00 PM", "Tomorrow, 10:30 AM", "Mon, Jun 22, 9:00 AM". */
export function snoozeTimeLabel(until: Date): string {
  const time = clockLabel(until)
  if (isToday(until)) return `Today, ${time}`
  if (isTomorrow(until)) return `Tomorrow, ${time}`
  const day = isSameYear(until, new Date()) ? "EEE, MMM d" : "EEE, MMM d, y"
  return `${format(until, day)}, ${time}`
}

/** The same inside a sentence: "until tomorrow, 10:30 AM". */
export function snoozeTimePhrase(until: Date): string {
  return snoozeTimeLabel(until).replace(/^To/, "to")
}

/**
 * Which of two an instant is, in the hour that repeats when the clocks go back
 * (1:30 AM comes twice); null at any other time.
 */
function repeatOf(at: Date): "first" | "second" | null {
  const day = 24 * 60 * MINUTE_MS
  const back =
    (new Date(at.getTime() + day).getTimezoneOffset() -
      new Date(at.getTime() - day).getTimezoneOffset()) *
    MINUTE_MS
  if (back <= 0) return null
  const wall = format(at, "yyyy-MM-dd HH:mm")
  const sameWall = (time: number) =>
    format(new Date(time), "yyyy-MM-dd HH:mm") === wall
  if (sameWall(at.getTime() - back)) return "second"
  return sameWall(at.getTime() + back) ? "first" : null
}

/** "4:00 PM"; "1:30 AM EDT" when that time comes twice that day. */
export function clockLabel(at: Date): string {
  const time = format(at, "p")
  return repeatOf(at) ? `${time} ${shortTimeZoneLabel(at)}` : time
}

export interface TimeOption {
  /** What the clock reads, as timeKey gives it. */
  key: string
  label: string
  at: Date
}

/**
 * A time of day to look for on any day: "HH:mm", or "HH:mm+" the second time
 * the clock reads it.
 */
export function timeKey(at: Date): string {
  return `${format(at, "HH:mm")}${repeatOf(at) === "second" ? "+" : ""}`
}

/**
 * Every quarter of an hour `day` has, and `own` ("HH:mm") when it falls between
 * two. Read off the day as it passes, so on a day the clocks change an hour
 * that is skipped is not offered, and one that repeats is offered twice.
 */
export function timeOptions(day: Date, own: string): TimeOption[] {
  const options: TimeOption[] = []
  const end = startOfDay(addDays(day, 1)).getTime()
  for (let time = startOfDay(day).getTime(); time < end; time += MINUTE_MS) {
    const at = new Date(time)
    if (
      at.getMinutes() % TIME_STEP_MINUTES === 0 ||
      format(at, "HH:mm") === own
    ) {
      options.push({ key: timeKey(at), label: clockLabel(at), at })
    }
  }
  return options
}

/**
 * The option for a timeKey, or undefined on a day that skips it. A second time
 * is the plain one on a day that has it once.
 */
export function findTime(
  options: readonly TimeOption[],
  key: string
): TimeOption | undefined {
  return (
    options.find((option) => option.key === key) ??
    options.find((option) => option.key === key.slice(0, 5))
  )
}

/** A timeKey as a clock shows it, whether or not a day has it. */
export function timeKeyLabel(key: string): string {
  const [hours, minutes] = key.slice(0, 5).split(":").map(Number)
  // Any day without a clock change will do.
  return format(new Date(2000, 0, 1, hours, minutes), "p")
}

/** "India Standard Time (UTC+5:30)", as it is at `at`: clocks change. */
export function timeZoneLabel(at: Date): string {
  const offset = zoneName(at, "shortOffset").replace("GMT", "UTC")
  const name = zoneName(at, "long")
  return name.startsWith("GMT") ? offset : `${name} (${offset})`
}

/** "EST" where the browser has an abbreviation, otherwise "UTC+5:30". */
export function shortTimeZoneLabel(at: Date): string {
  return zoneName(at, "short").replace("GMT+", "UTC+").replace("GMT-", "UTC-")
}

function zoneName(at: Date, style: "short" | "long" | "shortOffset"): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZoneName: style })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? ""
  )
}
