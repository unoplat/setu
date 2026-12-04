import * as React from "react"
import {
  MutationObserver,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import {
  differenceInCalendarDays,
  format,
  isSameMonth,
  isSameYear,
  parseISO,
} from "date-fns"
import type { FrappeConfig, FrappeError } from "frappe-react-sdk"
import { toast } from "sonner"

import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappe, useFrappeGetQuery } from "@/lib/frappe-query"
import { formatShortDay } from "@/lib/milestones"
import { queryKeys } from "@/lib/query-keys"

/**
 * Personal todos ("My todos"): private checklist records stored as Envision
 * Todo (setu/api/todo.py). Grouping into Overdue, Today, Upcoming and Done
 * happens here from `end_date` vs today and is never persisted.
 */

export interface Todo {
  name: string
  title: string
  /** Linked Envision Todo List name, or null when "Not in a list". */
  todo_list: string | null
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

export interface TodoList {
  name: string
  title: string
  /** Optional plain-text note shown under the list heading, or "". */
  notes: string
  open_count: number
  done_count: number
  total_count: number
  /** ISO datetime with offset. */
  creation: string
  /** ISO datetime with offset. */
  modified: string
}

/** Matches the Frappe `Data` column limit on `Envision Todo.title` and `Envision Todo List.title`. */
export const TODO_TITLE_MAX_LENGTH = 140
export const TODO_LIST_TITLE_MAX_LENGTH = 140

/** The list: open todos + todos done in the last 7 days, as a bare array. */
export const TODOS_KEY = queryKeys.todos.list

/** The user's personal todo lists with all-time counts, as a bare array. */
export const TODO_LISTS_KEY = queryKeys.todos.lists

/** One todo, cached as Frappe sends it (`{ message }`). */
export function todoKey(name: string) {
  return queryKeys.todos.detail(name)
}

/** Every todo mutation shares this prefix (see invalidateTodosWhenIdle). */
const TODO_MUTATIONS = ["todos"] as const
const SET_DONE_KEY = ["todos", "set-done"] as const

function fetchTodos(call: FrappeConfig["call"]) {
  return call
    .get<{ message: Todo[] }>("setu.api.todo.list_todos")
    .then((response) => response.message)
}

function fetchTodoLists(call: FrappeConfig["call"]) {
  return call
    .get<{ message: TodoList[] }>("setu.api.todo.list_todo_lists")
    .then((response) => response.message)
}

/** Open todos + todos completed in the last 7 days, cached as the bare list. */
export function useTodos() {
  const { call } = useFrappe()
  return useQuery({ queryKey: TODOS_KEY, queryFn: () => fetchTodos(call) })
}

/** Personal todo lists with all-time open/done counts, cached as a bare array. */
export function useTodoLists() {
  const { call } = useFrappe()
  return useQuery({
    queryKey: TODO_LISTS_KEY,
    queryFn: () => fetchTodoLists(call),
  })
}

/** Single todo detail (refetches on focus for conflict detection). */
export function useTodo(name: string | null) {
  return useFrappeGetQuery<{ message: Todo }>(
    "setu.api.todo.get_todo",
    name ? { name } : undefined,
    todoKey(name ?? ""),
    { enabled: name !== null }
  )
}

/**
 * Count of open todos for the sidebar badge: the same list query the page
 * uses (one request, one cache), narrowed with `select` so the sidebar only
 * re-renders when the count changes.
 */
export function useOpenTodoCount(): number {
  const { call } = useFrappe()
  const { data } = useQuery({
    queryKey: TODOS_KEY,
    queryFn: () => fetchTodos(call),
    select: countOpen,
  })
  return data ?? 0
}

function countOpen(todos: Todo[]): number {
  return todos.filter((todo) => !todo.is_done).length
}

// Cache helpers ---------------------------------------------------------------

/** Replace one todo in the list, leaving every other row as it is. */
function patchListItem(
  queryClient: QueryClient,
  name: string,
  update: (todo: Todo) => Todo
) {
  queryClient.setQueryData<Todo[]>(TODOS_KEY, (current) =>
    current?.map((item) => (item.name === name ? update(item) : item))
  )
}

/** Replace the detail record, when one is cached. */
function patchDetail(
  queryClient: QueryClient,
  name: string,
  update: (todo: Todo) => Todo
) {
  queryClient.setQueryData<{ message: Todo }>(todoKey(name), (current) =>
    current ? { message: update(current.message) } : current
  )
}

/** Write a saved todo into both caches. */
function writeSaved(queryClient: QueryClient, saved: Todo) {
  patchListItem(queryClient, saved.name, () => saved)
  queryClient.setQueryData<{ message: Todo }>(todoKey(saved.name), {
    message: saved,
  })
}

/** Adjust cached open/done/total counts for one todo list optimistically. */
function adjustListCounts(
  queryClient: QueryClient,
  listName: string | null | undefined,
  delta: { open?: number; done?: number }
) {
  if (!listName) return
  queryClient.setQueryData<TodoList[]>(TODO_LISTS_KEY, (current) =>
    current?.map((list) => {
      if (list.name !== listName) return list
      const open_count = Math.max(0, list.open_count + (delta.open ?? 0))
      const done_count = Math.max(0, list.done_count + (delta.done ?? 0))
      return {
        ...list,
        open_count,
        done_count,
        total_count: open_count + done_count,
      }
    })
  )
}

/**
 * Refetch the list only when no other todo mutation is still running
 * (called from a mutation's own onSettled, where it still counts as one).
 * A refetch landing while another tick is in flight could show that row
 * un-ticked for a moment; the last mutation to settle refetches instead.
 * https://tkdodo.eu/blog/concurrent-optimistic-updates-in-react-query
 */
function invalidateTodosWhenIdle(queryClient: QueryClient) {
  if (queryClient.isMutating({ mutationKey: TODO_MUTATIONS }) === 1) {
    void queryClient.invalidateQueries({ queryKey: TODOS_KEY })
    void queryClient.invalidateQueries({ queryKey: TODO_LISTS_KEY })
  }
}

// Mutations -------------------------------------------------------------------

/** Create a personal todo and insert it into the list cache. */
export function useCreateTodo() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationKey: ["todos", "create"],
    mutationFn: (input: {
      title: string
      description?: string
      start_date?: string
      end_date?: string
      todo_list?: string | null
    }) =>
      call
        .post<{ message: Todo }>("setu.api.todo.create_todo", {
          title: input.title,
          description: input.description || undefined,
          start_date: input.start_date || undefined,
          end_date: input.end_date || undefined,
          todo_list: input.todo_list || undefined,
        })
        .then((response) => response.message),
    onSuccess: async (created) => {
      await queryClient.cancelQueries({ queryKey: TODOS_KEY })
      queryClient.setQueryData<Todo[]>(TODOS_KEY, (current) =>
        current ? [created, ...current] : [created]
      )
      adjustListCounts(queryClient, created.todo_list, { open: 1 })
    },
    onSettled: () => invalidateTodosWhenIdle(queryClient),
  })
  return mutateAsync
}

interface SetDoneVariables {
  todo: Todo
  done: boolean
}

interface SetDoneContext {
  /** The row as it was before this tick, for a rollback of this row only. */
  previous: Todo | undefined
  /** What this tick wrote, so a rollback never undoes a later change. */
  optimistic: Todo
}

/** Other set-done calls for the same todo that are still pending or queued. */
function otherPendingFor(queryClient: QueryClient, name: string): number {
  return (
    queryClient.isMutating({
      mutationKey: SET_DONE_KEY,
      predicate: (mutation) =>
        (mutation.state.variables as SetDoneVariables | undefined)?.todo
          .name === name,
    }) - 1
  )
}

/**
 * Optimistically mark a todo done or open (also called by inline Undo).
 *
 * Built so rapid ticks never lose one (the SWR version discarded an older
 * overlapping mutation on the list key):
 * - Each call is its own TanStack mutation, patching only its own row with
 *   a functional `setQueryData`, so ticks on different todos compose.
 * - `scope: todo:<name>` runs calls on the same todo one after another, so
 *   tick → Undo reaches the server in that order (onMutate still runs at
 *   once, so the row flips immediately while the Undo waits its turn).
 * - A failure rolls back this row only, and only if nothing changed it
 *   since; never a whole-list snapshot, which would undo other ticks.
 * - The list is refetched once, by the last todo mutation to settle.
 */
export function useSetTodoDone() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()

  return React.useCallback(
    (todo: Todo, done: boolean): Promise<Todo> => {
      const observer = new MutationObserver<
        Todo,
        FrappeError,
        SetDoneVariables,
        SetDoneContext
      >(queryClient, {
        mutationKey: SET_DONE_KEY,
        scope: { id: `todo:${todo.name}` },
        mutationFn: ({ todo: target, done: nextDone }) =>
          call
            .post<{ message: Todo }>("setu.api.todo.set_done", {
              name: target.name,
              done: nextDone ? 1 : 0,
            })
            .then((response) => response.message),
        onMutate: async ({ todo: target, done: nextDone }) => {
          // A refetch in flight would land over the optimistic row.
          await Promise.all([
            queryClient.cancelQueries({ queryKey: TODOS_KEY }),
            queryClient.cancelQueries({ queryKey: TODO_LISTS_KEY }),
            queryClient.cancelQueries({ queryKey: todoKey(target.name) }),
          ])
          const previous =
            queryClient
              .getQueryData<Todo[]>(TODOS_KEY)
              ?.find((item) => item.name === target.name) ?? target
          const optimistic: Todo = {
            ...previous,
            is_done: nextDone,
            completed_on: nextDone ? new Date().toISOString() : null,
          }
          patchListItem(queryClient, target.name, () => optimistic)
          patchDetail(queryClient, target.name, (current) => ({
            ...current,
            is_done: optimistic.is_done,
            completed_on: optimistic.completed_on,
          }))
          if (previous.is_done !== nextDone) {
            adjustListCounts(
              queryClient,
              previous.todo_list,
              nextDone ? { open: -1, done: 1 } : { open: 1, done: -1 }
            )
          }
          return { previous, optimistic }
        },
        onSuccess: (saved) => {
          // A later call on this todo (an Undo queued behind this tick) has
          // already shown its own state; let it write back instead.
          if (otherPendingFor(queryClient, saved.name) > 0) return
          writeSaved(queryClient, saved)
        },
        onError: (error, { todo: target, done: nextDone }, context) => {
          if (context?.previous) {
            const { previous, optimistic } = context
            let rolledBack = false
            // Only if the row still shows this call's change.
            patchListItem(queryClient, target.name, (current) => {
              if (
                current.is_done === optimistic.is_done &&
                current.completed_on === optimistic.completed_on
              ) {
                rolledBack = true
                return previous
              }
              return current
            })
            if (rolledBack && previous.is_done !== optimistic.is_done) {
              adjustListCounts(
                queryClient,
                previous.todo_list,
                optimistic.is_done
                  ? { open: 1, done: -1 }
                  : { open: -1, done: 1 }
              )
            }
            void queryClient.invalidateQueries({
              queryKey: todoKey(target.name),
            })
          }
          toast.error(
            nextDone
              ? `“${target.title}” couldn’t be marked done`
              : `“${target.title}” couldn’t be reopened`,
            { description: frappeErrorMessage(error) }
          )
        },
        onSettled: () => invalidateTodosWhenIdle(queryClient),
      })
      return observer.mutate({ todo, done })
    },
    [call, queryClient]
  )
}

/** Update fields on a todo and keep both the list and detail caches in sync. */
export function useUpdateTodo() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationKey: ["todos", "update"],
    mutationFn: (input: {
      name: string
      title?: string
      description?: string
      start_date?: string
      end_date?: string
      todo_list?: string
      modified?: string
    }) =>
      call
        .post<{ message: Todo }>("setu.api.todo.update_todo", input)
        .then((response) => response.message),
    onSuccess: (saved) => {
      const previous =
        queryClient
          .getQueryData<Todo[]>(TODOS_KEY)
          ?.find((item) => item.name === saved.name) ??
        queryClient.getQueryData<{ message: Todo }>(todoKey(saved.name))
          ?.message
      writeSaved(queryClient, saved)
      if (previous && previous.todo_list !== saved.todo_list) {
        const deltaRemove = saved.is_done ? { done: -1 } : { open: -1 }
        const deltaAdd = saved.is_done ? { done: 1 } : { open: 1 }
        adjustListCounts(queryClient, previous.todo_list, deltaRemove)
        adjustListCounts(queryClient, saved.todo_list, deltaAdd)
      }
    },
    onSettled: (_data, _error, variables) => {
      if (variables.todo_list !== undefined) {
        invalidateTodosWhenIdle(queryClient)
      }
    },
  })
  return mutateAsync
}

/** Permanently delete a todo and remove it from both caches. */
export function useDeleteTodo() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationKey: ["todos", "delete"],
    mutationFn: (name: string) =>
      call
        .post<{
          message: { name: string; title: string }
        }>("setu.api.todo.delete_todo", { name })
        .then((response) => response.message),
    onSuccess: (_deleted, name) => {
      const previous =
        queryClient
          .getQueryData<Todo[]>(TODOS_KEY)
          ?.find((item) => item.name === name) ??
        queryClient.getQueryData<{ message: Todo }>(todoKey(name))?.message
      queryClient.removeQueries({ queryKey: todoKey(name), exact: true })
      queryClient.setQueryData<Todo[]>(TODOS_KEY, (current) =>
        current?.filter((item) => item.name !== name)
      )
      if (previous?.todo_list) {
        adjustListCounts(
          queryClient,
          previous.todo_list,
          previous.is_done ? { done: -1 } : { open: -1 }
        )
      }
    },
    onSettled: () => invalidateTodosWhenIdle(queryClient),
  })
  return mutateAsync
}

/** Create a personal todo list and append it to the lists cache. */
export function useCreateTodoList() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationKey: ["todos", "lists", "create"],
    mutationFn: (input: { title: string; notes?: string }) =>
      call
        .post<{ message: TodoList }>("setu.api.todo.create_todo_list", {
          title: input.title,
          notes: input.notes || undefined,
        })
        .then((response) => response.message),
    onSuccess: async (created) => {
      await queryClient.cancelQueries({ queryKey: TODO_LISTS_KEY })
      queryClient.setQueryData<TodoList[]>(TODO_LISTS_KEY, (current) =>
        current ? [...current, created] : [created]
      )
    },
    onSettled: () => invalidateTodosWhenIdle(queryClient),
  })
  return mutateAsync
}

/** Update a personal todo list's title and/or notes. */
export function useUpdateTodoList() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationKey: ["todos", "lists", "update"],
    mutationFn: (input: { name: string; title?: string; notes?: string }) =>
      call
        .post<{ message: TodoList }>("setu.api.todo.update_todo_list", input)
        .then((response) => response.message),
    onSuccess: (saved) => {
      queryClient.setQueryData<TodoList[]>(TODO_LISTS_KEY, (current) =>
        current?.map((item) => (item.name === saved.name ? saved : item))
      )
    },
  })
  return mutateAsync
}

/** Permanently delete a personal todo list and every todo inside it. */
export function useDeleteTodoList() {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationKey: ["todos", "lists", "delete"],
    mutationFn: (name: string) =>
      call
        .post<{
          message: { name: string; title: string; deleted_todos: number }
        }>("setu.api.todo.delete_todo_list", { name })
        .then((response) => response.message),
    onSuccess: (_deleted, name) => {
      const removedTodos =
        queryClient
          .getQueryData<Todo[]>(TODOS_KEY)
          ?.filter((item) => item.todo_list === name) ?? []
      for (const todo of removedTodos) {
        queryClient.removeQueries({ queryKey: todoKey(todo.name), exact: true })
      }
      queryClient.setQueryData<Todo[]>(TODOS_KEY, (current) =>
        current?.filter((item) => item.todo_list !== name)
      )
      queryClient.setQueryData<TodoList[]>(TODO_LISTS_KEY, (current) =>
        current?.filter((item) => item.name !== name)
      )
    },
    onSettled: () => invalidateTodosWhenIdle(queryClient),
  })
  return mutateAsync
}

/** Refetch one todo and the list, e.g. after a save conflict. */
export function useRefreshTodo() {
  const queryClient = useQueryClient()
  return React.useCallback(
    (name: string) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: todoKey(name) }),
        queryClient.invalidateQueries({ queryKey: TODOS_KEY }),
      ]),
    [queryClient]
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

export interface TodoListGroup extends GroupedTodos {
  /** Null represents the "Not in a list" section at the bottom. */
  list: TodoList | null
}

export interface GroupedTodosByList {
  lists: TodoListGroup[]
  loose: TodoListGroup
  totals: {
    open: number
    today: number
    overdue: number
    doneThisWeek: number
    listCount: number
    activeListCount: number
    looseOpen: number
  }
}

/**
 * Partition todos into named list groups (preserving creation order) plus a
 * trailing "Not in a list" group, with Overdue / Today / Upcoming / Done inside
 * each group.
 */
export function groupTodosByList(
  todos: readonly Todo[],
  todoLists: readonly TodoList[],
  pendingUndo: ReadonlySet<string> = new Set(),
  now = new Date()
): GroupedTodosByList {
  const buckets = new Map<string, Todo[]>()
  for (const list of todoLists) {
    buckets.set(list.name, [])
  }
  const looseTodos: Todo[] = []

  for (const todo of todos) {
    const bucket = todo.todo_list ? buckets.get(todo.todo_list) : undefined
    if (bucket) {
      bucket.push(todo)
    } else {
      looseTodos.push(todo)
    }
  }

  let open = 0
  let today = 0
  let overdue = 0
  let doneThisWeek = 0
  let activeListCount = 0

  const lists: TodoListGroup[] = todoLists.map((list) => {
    const grouped = groupTodos(buckets.get(list.name) ?? [], pendingUndo, now)
    open += grouped.counts.open
    today += grouped.counts.today
    overdue += grouped.counts.overdue
    doneThisWeek += grouped.counts.doneThisWeek
    if (grouped.counts.open > 0) activeListCount += 1
    return { list, ...grouped }
  })

  const looseGrouped = groupTodos(looseTodos, pendingUndo, now)
  open += looseGrouped.counts.open
  today += looseGrouped.counts.today
  overdue += looseGrouped.counts.overdue
  doneThisWeek += looseGrouped.counts.doneThisWeek

  return {
    lists,
    loose: { list: null, ...looseGrouped },
    totals: {
      open,
      today,
      overdue,
      doneThisWeek,
      listCount: todoLists.length,
      activeListCount,
      looseOpen: looseGrouped.counts.open,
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
