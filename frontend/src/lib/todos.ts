import * as React from "react"
import {
  differenceInCalendarDays,
  format,
  isSameMonth,
  isSameYear,
  parseISO,
} from "date-fns"
import {
  FrappeContext,
  useFrappeGetCall,
  useFrappePostCall,
  useSWR,
  useSWRConfig,
  type FrappeConfig,
  type FrappeError,
} from "frappe-react-sdk"
import { toast } from "sonner"

import { frappeErrorMessage } from "@/lib/frappe-error"
import { formatShortDay } from "@/lib/milestones"

/**
 * Personal todos ("My todos"): private checklist records stored as Envision
 * Todo (setu/api/todo.py). Grouping into Overdue, Today, Upcoming and Done
 * happens here from `end_date` vs today and is never persisted.
 */

export interface Todo {
  name: string
  title: string
  /** Rich text HTML from DescriptionEditor, or "" when empty. */
  description: string
  /** ISO day ("YYYY-MM-DD"), or null when unset. */
  start_date: string | null
  /** ISO day ("YYYY-MM-DD"), or null when unset. */
  end_date: string | null
  is_done: boolean
  /** ISO datetime with offset when done, else null. */
  completed_on: string | null
  /** ISO datetime with offset. */
  creation: string
  /** ISO datetime with offset; used for conflict detection on saves. */
  modified: string
}

export const TODOS_KEY = "envision:todos"

export function todoKey(name: string) {
  return ["envision:todo", name] as const
}

/** Open todos + todos completed in the last 7 days, cached as the bare list. */
export function useTodos() {
  const { call } = React.useContext(FrappeContext) as FrappeConfig
  return useSWR<Todo[], FrappeError>(TODOS_KEY, () =>
    call
      .get<{ message: Todo[] }>("setu.api.todo.list_todos")
      .then((response) => response.message)
  )
}

/** Single todo detail (revalidates on focus for conflict detection). */
export function useTodo(name: string | null) {
  return useFrappeGetCall<{ message: Todo }>(
    "setu.api.todo.get_todo",
    name ? { name } : undefined,
    name ? todoKey(name) : null
  )
}

/** Count of open todos, sharing the list's SWR cache. */
export function useOpenTodoCount(): number {
  const { data } = useTodos()
  return React.useMemo(
    () => (data ?? []).filter((todo) => !todo.is_done).length,
    [data]
  )
}

/** Create a personal todo and insert it into the list cache. */
export function useCreateTodo() {
  const { mutate } = useSWRConfig()
  const create = useFrappePostCall<{ message: Todo }>(
    "setu.api.todo.create_todo"
  )

  return React.useCallback(
    async (input: {
      title: string
      description?: string
      start_date?: string
      end_date?: string
    }) => {
      const response = await create.call({
        title: input.title,
        description: input.description || undefined,
        start_date: input.start_date || undefined,
        end_date: input.end_date || undefined,
      })
      const created = response.message
      await mutate<Todo[]>(
        TODOS_KEY,
        (current) => (current ? [created, ...current] : [created]),
        { revalidate: true }
      )
      return created
    },
    [create, mutate]
  )
}

/**
 * Optimistically mark a todo done or open (also called by inline Undo).
 * Updates both the list and single-record caches immediately and rolls back
 * with a toast if the server refuses.
 */
export function useSetTodoDone() {
  const { mutate } = useSWRConfig()
  const toggle = useFrappePostCall<{ message: Todo }>("setu.api.todo.set_done")

  return React.useCallback(
    async (todo: Todo, done: boolean) => {
      const optimistic: Todo = {
        ...todo,
        is_done: done,
        completed_on: done ? new Date().toISOString() : null,
      }
      const listPatch = (current: Todo[] | undefined) =>
        (current ?? []).map((item) =>
          item.name === todo.name ? optimistic : item
        )

      void mutate<{ message: Todo }>(
        todoKey(todo.name),
        (current) =>
          current
            ? { message: { ...current.message, ...optimistic } }
            : current,
        { revalidate: false }
      )

      try {
        const updated = await mutate<Todo[]>(
          TODOS_KEY,
          async (current) => {
            const response = await toggle.call({
              name: todo.name,
              done: done ? 1 : 0,
            })
            const saved = response.message
            void mutate<{ message: Todo }>(
              todoKey(todo.name),
              { message: saved },
              { revalidate: false }
            )
            return (current ?? []).map((item) =>
              item.name === saved.name ? saved : item
            )
          },
          {
            optimisticData: listPatch,
            rollbackOnError: true,
            populateCache: true,
            revalidate: false,
          }
        )
        return updated?.find((item) => item.name === todo.name) ?? optimistic
      } catch (error) {
        void mutate(todoKey(todo.name))
        toast.error(
          done
            ? `“${todo.title}” couldn’t be marked done`
            : `“${todo.title}” couldn’t be reopened`,
          { description: frappeErrorMessage(error as FrappeError) }
        )
        throw error
      }
    },
    [mutate, toggle]
  )
}

/** Update fields on a todo and keep both the list and detail caches in sync. */
export function useUpdateTodo() {
  const { mutate } = useSWRConfig()
  const update = useFrappePostCall<{ message: Todo }>(
    "setu.api.todo.update_todo"
  )

  return React.useCallback(
    async (input: {
      name: string
      title?: string
      description?: string
      start_date?: string
      end_date?: string
      modified?: string
    }) => {
      const response = await update.call(input)
      const saved = response.message
      void mutate<{ message: Todo }>(
        todoKey(saved.name),
        { message: saved },
        { revalidate: false }
      )
      void mutate<Todo[]>(
        TODOS_KEY,
        (current) =>
          current
            ? current.map((item) => (item.name === saved.name ? saved : item))
            : current,
        { revalidate: false }
      )
      return saved
    },
    [mutate, update]
  )
}

/** Permanently delete a todo and remove it from both caches. */
export function useDeleteTodo() {
  const { mutate } = useSWRConfig()
  const remove = useFrappePostCall<{
    message: { name: string; title: string }
  }>("setu.api.todo.delete_todo")

  return React.useCallback(
    async (name: string) => {
      const response = await remove.call({ name })
      void mutate(todoKey(name), undefined, { revalidate: false })
      void mutate<Todo[]>(
        TODOS_KEY,
        (current) =>
          current ? current.filter((item) => item.name !== name) : current,
        { revalidate: false }
      )
      return response.message
    },
    [mutate, remove]
  )
}

// Grouping and formatting -----------------------------------------------------

export function todayIso(now = new Date()): string {
  return format(now, "yyyy-MM-dd")
}

export interface GroupedTodos {
  overdue: Todo[]
  today: Todo[]
  upcoming: Todo[]
  done: Todo[]
  counts: {
    open: number
    today: number
    overdue: number
    doneThisWeek: number
  }
}

/**
 * Partition todos into Overdue, Today, Upcoming and Done on the client.
 *
 * Rows in `pendingUndo` were just ticked: they stay visible in their open
 * group with an inline Undo button until their timer finishes, while the
 * open/today/overdue header counts already reflect their ticked state.
 */
export function groupTodos(
  todos: readonly Todo[],
  pendingUndo: ReadonlySet<string> = new Set(),
  now = new Date()
): GroupedTodos {
  const today = todayIso(now)
  const overdue: Todo[] = []
  const todayGroup: Todo[] = []
  const upcoming: Todo[] = []
  const done: Todo[] = []

  let openCount = 0
  let todayCount = 0
  let overdueCount = 0
  let doneThisWeekCount = 0

  for (const todo of todos) {
    if (todo.is_done) {
      doneThisWeekCount += 1
    } else {
      openCount += 1
      if (todo.end_date && todo.end_date < today) overdueCount += 1
      else if (todo.end_date === today) todayCount += 1
    }

    if (todo.is_done && !pendingUndo.has(todo.name)) {
      done.push(todo)
      continue
    }

    if (todo.end_date && todo.end_date < today) {
      overdue.push(todo)
    } else if (todo.end_date === today) {
      todayGroup.push(todo)
    } else {
      upcoming.push(todo)
    }
  }

  overdue.sort(compareOpenTodos)
  todayGroup.sort(compareByCreation)
  upcoming.sort(compareOpenTodos)
  done.sort((a, b) => {
    const aTime = a.completed_on ?? a.modified
    const bTime = b.completed_on ?? b.modified
    return bTime.localeCompare(aTime)
  })

  return {
    overdue,
    today: todayGroup,
    upcoming,
    done,
    counts: {
      open: openCount,
      today: todayCount,
      overdue: overdueCount,
      doneThisWeek: doneThisWeekCount,
    },
  }
}

function compareOpenTodos(a: Todo, b: Todo): number {
  if (a.end_date && b.end_date) {
    const byEnd = a.end_date.localeCompare(b.end_date)
    if (byEnd !== 0) return byEnd
  } else if (a.end_date) {
    return -1
  } else if (b.end_date) {
    return 1
  }
  return compareByCreation(a, b)
}

function compareByCreation(a: Todo, b: Todo): number {
  return a.creation.localeCompare(b.creation)
}

/**
 * First non-empty plain-text line of a rich-text description, for the list row
 * preview. Preserves block boundaries so two paragraphs don't run together.
 */
export function firstLineOfHtml(html: string): string {
  if (!html) return ""
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(html, "text/html")
    const blocks = doc.body.querySelectorAll(
      "p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, div"
    )
    for (const block of blocks) {
      // Skip wrapper divs that contain nested blocks.
      if (
        block.tagName === "DIV" &&
        block.querySelector("p, li, h1, h2, h3, h4, h5, h6, blockquote, pre")
      ) {
        continue
      }
      const line = (block.textContent ?? "")
        .split(/\r?\n/)
        .map((part) => part.trim())
        .find(Boolean)
      if (line) return line
    }
    const fallback = (doc.body.textContent ?? "")
      .split(/\r?\n/)
      .map((part) => part.trim())
      .find(Boolean)
    return fallback ?? ""
  }
  return (
    html
      .replace(/<[^>]+>/g, "\n")
      .split(/\r?\n/)
      .map((part) => part.trim())
      .find(Boolean) ?? ""
  )
}

/** Convert quick-add plain text into simple escaped HTML paragraphs. */
export function plainTextToHtml(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ""
  return trimmed
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("")
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

/** Compact range like "Nov 25 → 27" or "Nov 30 → Dec 3". */
export function formatCompactRange(
  start: string | null,
  end: string | null,
  now = new Date()
): string {
  if (!end) return ""
  if (!start || start === end) return formatShortDay(end, now)
  const from = parseISO(start)
  const to = parseISO(end)
  if (isSameYear(from, to) && isSameMonth(from, to)) {
    const startStr = format(from, "MMM d")
    const endStr = format(to, isSameYear(to, now) ? "d" : "d, yyyy")
    return `${startStr} → ${endStr}`
  }
  return `${formatShortDay(start, now)} → ${formatShortDay(end, now)}`
}

/** "Wed, Nov 25" (adding year only if not the current year). */
export function formatWeekdayDay(iso: string, now = new Date()): string {
  const date = parseISO(iso)
  return format(date, isSameYear(date, now) ? "EEE, MMM d" : "EEE, MMM d, yyyy")
}

/** Quick-add date chip text: "Mon, Nov 30 → Wed, Dec 2" or single date. */
export function formatQuickAddDates(
  startDate: string,
  endDate: string,
  now = new Date()
): string {
  if (!endDate) return "Start → End"
  if (!startDate || startDate === endDate) {
    const days = differenceInCalendarDays(parseISO(endDate), now)
    if (days === 0) return "Today"
    if (days === 1) return "Tomorrow"
    return formatWeekdayDay(endDate, now)
  }
  return `${formatWeekdayDay(startDate, now)} → ${formatWeekdayDay(endDate, now)}`
}

export interface RowDateDisplay {
  label: string
  sublabel: string | null
  overdue: boolean
}

/** What the right-hand date lane on a todo row displays. */
export function formatTodoRowDate(
  todo: Todo,
  now = new Date()
): RowDateDisplay {
  if (todo.is_done) {
    if (!todo.completed_on) {
      return { label: "Done", sublabel: null, overdue: false }
    }
    const completed = new Date(todo.completed_on)
    const daysAgo = differenceInCalendarDays(now, completed)
    const label =
      daysAgo <= 0
        ? "Done today"
        : daysAgo === 1
          ? "Done yesterday"
          : daysAgo < 7
            ? `Done ${format(completed, "EEE")}`
            : `Done ${format(completed, "MMM d")}`
    return { label, sublabel: null, overdue: false }
  }

  if (!todo.end_date) {
    return { label: "", sublabel: null, overdue: false }
  }

  const end = parseISO(todo.end_date)
  const daysUntilEnd = differenceInCalendarDays(end, now)
  const hasRange = Boolean(todo.start_date && todo.start_date !== todo.end_date)

  if (daysUntilEnd < 0) {
    const late = -daysUntilEnd
    return {
      label: formatCompactRange(todo.start_date, todo.end_date, now),
      sublabel: late === 1 ? "1 day late" : `${late} days late`,
      overdue: true,
    }
  }

  if (daysUntilEnd === 0) {
    if (hasRange) {
      return {
        label: formatCompactRange(todo.start_date, todo.end_date, now),
        sublabel: "Ends today",
        overdue: false,
      }
    }
    return { label: "Today", sublabel: null, overdue: false }
  }

  if (hasRange && todo.start_date) {
    const start = parseISO(todo.start_date)
    const daysUntilStart = differenceInCalendarDays(start, now)
    let sublabel: string
    if (daysUntilStart > 0) {
      sublabel =
        daysUntilStart === 1
          ? "Starts tomorrow"
          : daysUntilStart <= 6
            ? `Starts ${format(start, "EEE")}`
            : `Starts ${formatShortDay(todo.start_date, now)}`
    } else if (daysUntilStart === 0) {
      sublabel = "Starts today"
    } else {
      sublabel =
        daysUntilEnd === 1
          ? "Ends tomorrow"
          : daysUntilEnd <= 6
            ? `Ends ${format(end, "EEE")}`
            : "In progress"
    }
    return {
      label: formatCompactRange(todo.start_date, todo.end_date, now),
      sublabel,
      overdue: false,
    }
  }

  return {
    label: daysUntilEnd === 1 ? "Tomorrow" : formatShortDay(todo.end_date, now),
    sublabel: null,
    overdue: false,
  }
}

/** Detail panel hint next to the Start → End pills. */
export function formatTodoDetailHint(
  startDate: string,
  endDate: string,
  isDone: boolean,
  now = new Date()
): { text: string; tone: "destructive" | "primary" | "muted" } | null {
  if (isDone || !endDate) return null
  const end = parseISO(endDate)
  const daysUntilEnd = differenceInCalendarDays(end, now)
  if (daysUntilEnd < 0) {
    const late = -daysUntilEnd
    return {
      text: late === 1 ? "1 day late" : `${late} days late`,
      tone: "destructive",
    }
  }
  if (daysUntilEnd === 0) {
    return { text: "Ends today", tone: "primary" }
  }
  if (startDate && startDate !== endDate) {
    const start = parseISO(startDate)
    const daysUntilStart = differenceInCalendarDays(start, now)
    if (daysUntilStart > 0) {
      return {
        text:
          daysUntilStart === 1
            ? "Starts tomorrow"
            : daysUntilStart <= 6
              ? `Starts ${format(start, "EEE")}`
              : `Starts ${formatShortDay(startDate, now)}`,
        tone: "muted",
      }
    }
    if (daysUntilStart === 0) {
      return { text: "Starts today", tone: "muted" }
    }
  }
  if (daysUntilEnd === 1) {
    return { text: "Ends tomorrow", tone: "muted" }
  }
  if (daysUntilEnd <= 6) {
    return { text: `Ends ${format(end, "EEE")}`, tone: "muted" }
  }
  return { text: `In ${daysUntilEnd} days`, tone: "muted" }
}
