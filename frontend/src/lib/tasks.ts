import * as React from "react"
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { format } from "date-fns"
import type { FrappeError } from "frappe-react-sdk"
import { BugIcon, SquareCheckIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"

import type {
  KanbanData,
  KanbanItem,
  KanbanPaletteSwatch,
} from "@/components/kanban-board"
import type { Assignee } from "@/lib/assignees"
import { useConfirmCount } from "@/lib/confirm-count"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappe, useFrappeGetQuery } from "@/lib/frappe-query"
import { milestoneProgressFilter } from "@/lib/milestones"
import type { Module } from "@/lib/modules"
import { queryKeys } from "@/lib/query-keys"

/**
 * A project's Tasks as the Board shows them: standard ERPNext Task records,
 * minus the milestones (Tasks with Is Milestone checked, which have a
 * section of their own) and templates.
 */

export interface TaskSummary {
  name: string
  subject: string
  status: string
  priority: string | null
  /** ERPNext's Task.type as Envision shows it: blank or unknown reads "Task". */
  type: TaskType
  /** Dates, or datetimes on ERPNext versions that store one. */
  exp_start_date: string | null
  exp_end_date: string | null
  /** Everyone assigned, first assigned first. From Frappe's ToDo records, so
   *  a Done Task keeps them (setu.api.milestone.assignees_of). */
  assignees: string[]
  /** Frappe's document tags: ",tag one,tag two". */
  _user_tags: string | null
  envision_milestone: string | null
  envision_module: string | null
  /** The Task it is a Subtask of; null for a top-level Task. */
  parent_task: string | null
  /** 1 when it may hold Subtasks: every Task Envision creates. */
  is_group: 0 | 1
}

/** Shared key so a create or move can invalidate the Board on screen. */
export function projectTasksKey(project: string) {
  return queryKeys.tasks.project(project)
}

/** A Board's Tasks from `method`, cached under `key` as the bare list. */
function useTaskList<T>(
  key: QueryKey,
  method: string,
  params?: Record<string, string>
) {
  const { call } = useFrappe()
  return useQuery({
    queryKey: key,
    queryFn: () =>
      call
        .get<{ message: T[] }>(method, params)
        .then((response) => response.message),
  })
}

/**
 * From setu.api.task.list_project_tasks, cached as the bare list, so a move
 * on the Board can show itself in the cache (project-board.tsx).
 */
export function useProjectTasks(project: string) {
  return useTaskList<TaskSummary>(
    projectTasksKey(project),
    "setu.api.task.list_project_tasks",
    { project }
  )
}

/**
 * A Task on My tasks (CONTEXT.md): one assigned to the signed-in user, on any
 * Envision-enabled Project, with that Project and the names of its Milestone
 * and Module, which the Card would otherwise look up in the Project's lists.
 */
export interface MyTask extends TaskSummary {
  project: string
  project_name: string
  milestone_subject: string | null
  module_name: string | null
  /** When its Status last changed (ISO datetime with offset), from its
   *  tracked changes, else its last change of any kind. */
  status_since: string | null
}

export const MY_TASKS_KEY = queryKeys.tasks.mine

/**
 * From setu.api.task.list_my_tasks, Done Tasks included, cached as the bare
 * list as the Project's are (my-tasks-board.tsx).
 */
export function useMyTasks() {
  return useTaskList<MyTask>(MY_TASKS_KEY, "setu.api.task.list_my_tasks")
}

/**
 * The Board's Cards: top-level Tasks only. A Subtask is listed on its
 * parent's page, and My tasks still lists the ones assigned to you.
 */
export function topLevelTasks<T extends TaskSummary>(tasks: T[]): T[] {
  return tasks.filter((task) => !task.parent_task)
}

/**
 * A Task's direct Subtasks from the list the Board already loads, and how
 * many of them are Done (Paper 09k), as useRelatedTasks does for a milestone.
 */
export function useSubtasks(project: string, parent: string) {
  const { data, isLoading } = useProjectTasks(project)
  const tasks = React.useMemo(
    () => (data ?? []).filter((task) => task.parent_task === parent),
    [data, parent]
  )
  return { tasks, ...progressOf(tasks), loading: isLoading || !data }
}

/**
 * How many of `tasks` are Done, out of those that count: Cancelled Tasks are
 * listed but count for nothing (setu.api.task.PROGRESS_TASKS).
 */
export function progressOf(tasks: TaskSummary[]): {
  total: number
  done: number
} {
  const counted = tasks.filter((task) => task.status !== "Cancelled")
  return {
    total: counted.length,
    done: counted.filter((task) => task.status === "Completed").length,
  }
}

/**
 * Every Task under `name`, at any depth, from the project list: what the
 * parent picker leaves out, since a Task cannot move under its own Subtask.
 */
export function descendantsOf(tasks: TaskSummary[], name: string): Set<string> {
  const children = new Map<string, string[]>()
  for (const task of tasks) {
    if (!task.parent_task) continue
    children.set(task.parent_task, [
      ...(children.get(task.parent_task) ?? []),
      task.name,
    ])
  }
  const found = new Set<string>()
  const queue = [...(children.get(name) ?? [])]
  for (let next = queue.shift(); next; next = queue.shift()) {
    if (found.has(next)) continue
    found.add(next)
    queue.push(...(children.get(next) ?? []))
  }
  return found
}

/** What ties a Task to the page it is listed on: one of the two. */
export type TaskLink = { milestone: string } | { module: string }

/**
 * The project's Tasks linked to one milestone or filed under one module, from
 * the list the Board already loads, and how many of them are Done. Cancelled
 * Tasks are listed but count for nothing (progressOf).
 */
export function useRelatedTasks(project: string, link: TaskLink) {
  const { data, isLoading } = useProjectTasks(project)
  const id = "milestone" in link ? link.milestone : link.module
  const field = "milestone" in link ? "envision_milestone" : "envision_module"
  const tasks = React.useMemo(
    () => (data ?? []).filter((task) => task[field] === id),
    [data, field, id]
  )
  return { tasks, ...progressOf(tasks), loading: isLoading || !data }
}

/**
 * The Board's columns, in Paper order (02 — Empty Mobile App Board), with
 * Cancelled after Done. Each one presents ERPNext Task Statuses under
 * Envision's names (CONTEXT.md, Status); Backlog and Blocked are the ones Envision
 * adds (setu/setup/property_setters.py). `status` is the Status a Task moved or
 * created there gets; `canCreate` is false for Cancelled, which has no "+":
 * work is cancelled, not created cancelled (setu.api.task.CREATE_STATUSES).
 */
export const BOARD_COLUMNS = [
  {
    id: "backlog",
    title: "Backlog",
    color: "backlog",
    statuses: ["Backlog"],
    status: "Backlog",
    canCreate: true,
  },
  {
    id: "todo",
    title: "Todo",
    color: "todo",
    statuses: ["Open", "Overdue"],
    status: "Open",
    canCreate: true,
  },
  {
    id: "in-progress",
    title: "In Progress",
    color: "in-progress",
    statuses: ["Working"],
    status: "Working",
    canCreate: true,
  },
  {
    id: "review",
    title: "Review",
    color: "review",
    statuses: ["Pending Review"],
    status: "Pending Review",
    canCreate: true,
  },
  {
    id: "blocked",
    title: "Blocked",
    color: "blocked",
    statuses: ["Blocked"],
    status: "Blocked",
    canCreate: true,
  },
  {
    id: "done",
    title: "Done",
    color: "done",
    statuses: ["Completed"],
    status: "Completed",
    canCreate: true,
  },
  {
    id: "cancelled",
    title: "Cancelled",
    color: "cancelled",
    statuses: ["Cancelled"],
    status: "Cancelled",
    canCreate: false,
  },
] as const

type BoardColumn = (typeof BOARD_COLUMNS)[number]

export type BoardColumnId = BoardColumn["id"]

/** The column a phone Board opens on: Todo, with Backlog a swipe before it. */
export const MOBILE_START_COLUMN: BoardColumnId = "todo"

/** The Statuses a Task can be moved to (setu.api.task.BOARD_STATUSES). */
export type BoardStatus = BoardColumn["status"]

/** The Statuses a Task can be created in (setu.api.task.CREATE_STATUSES). */
export type CreateStatus = Extract<BoardColumn, { canCreate: true }>["status"]

function isCreateColumn(
  column: BoardColumn
): column is Extract<BoardColumn, { canCreate: true }> {
  return column.canCreate
}

/** The columns a Task can be created in: every one but Cancelled. */
export const CREATE_COLUMNS = BOARD_COLUMNS.filter(isCreateColumn)

/** The Status a Task dragged into the column gets. */
export function columnStatus(columnId: string): BoardStatus {
  return (
    BOARD_COLUMNS.find((column) => column.id === columnId)?.status ?? "Open"
  )
}

/** The Status a Task created from the column's "+" gets. */
export function columnCreateStatus(columnId: string): CreateStatus {
  return (
    CREATE_COLUMNS.find((column) => column.id === columnId)?.status ?? "Open"
  )
}

/** Whether the column has a "+" (Cancelled has none). */
export function columnCanCreate(columnId: string): boolean {
  return CREATE_COLUMNS.some((column) => column.id === columnId)
}

/**
 * The Status a Task's column stands for, as the Status picker holds it:
 * Overdue is Todo's. Null for a Status no column shows (Template).
 */
export function boardStatus(status: string): BoardStatus | null {
  return (
    BOARD_COLUMNS.find((column) =>
      (column.statuses as readonly string[]).includes(status)
    )?.status ?? null
  )
}

/**
 * The Board column a Status lands in and its colour, as a CSS colour
 * (`var(--primary)`); undefined for Template.
 */
export function statusColumn(
  status: string
): { title: string; color: string | undefined } | undefined {
  const column = BOARD_COLUMNS.find((c) =>
    (c.statuses as readonly string[]).includes(status)
  )
  if (!column) return undefined
  const cssVar = BOARD_PALETTE.find((s) => s.id === column.color)?.cssVar
  return { title: column.title, color: cssVar && `var(${cssVar})` }
}

/** The Board column a Status lands in; undefined for Template. */
export function boardColumnOf(status: string): BoardColumnId | undefined {
  return BOARD_COLUMNS.find((column) =>
    (column.statuses as readonly string[]).includes(status)
  )?.id
}

export function isBoardColumnId(value: unknown): value is BoardColumnId {
  return BOARD_COLUMNS.some((column) => column.id === value)
}

/** A Task as its page needs it (setu.api.task.get_task, Paper 09). */
export interface TaskDetail {
  name: string
  subject: string
  /** The rich text editor's HTML, or "" when there is none. */
  description: string
  /** ERPNext's Status, Overdue and Cancelled included. */
  status: string
  priority: string | null
  /** Task or Bug (setu.api.task.TASK_TYPES); never blank. */
  type: TaskType
  /** ISO days, not the Task's datetimes. */
  start_date: string | null
  due_date: string | null
  /** The first assignee. Task screens use `assignees`. */
  assignee: Assignee | null
  /** Everyone assigned, first assigned first; closed assignments included,
   *  so a Done Task keeps them (setu.api.task.task_detail). */
  assignees: Assignee[]
  /** The linked milestone's and module's names (ids). */
  milestone: string | null
  module: string | null
  tags: string[]
  /** True when this Task or any ancestor is tagged github or actively linked. */
  requires_public_images?: boolean
  /**
   * The linked Issue's body uses formatting Envision can't keep, so the
   * description may only be edited on GitHub (setu.api.task.description_edit_on_github).
   */
  description_edit_on_github?: boolean
  project: string | null
  project_name: string | null
  /** The Task it is a Subtask of, or null. */
  parent_task: string | null
  /** Whether it may hold Subtasks; false for a Task made in Desk. */
  is_group: boolean
  /** Every Task above it, the top-level one first; [] when it has none. */
  ancestors: TaskAncestor[]
  owner: string
  /** ISO datetimes with their offsets. */
  creation: string
  modified: string
  /** Whether this user may edit it; read-only viewers get no editor. */
  can_write: boolean
  /** Whether this user may permanently delete it and its subtasks. */
  can_delete: boolean
}

/** A Task above another, for the breadcrumb and the Parent property. */
export interface TaskAncestor {
  name: string
  subject: string
}

/** The direct parent of a Subtask: the last of its ancestors. */
export function directParent(task: TaskDetail): TaskAncestor | undefined {
  return task.ancestors.at(-1)
}

export function taskKey(name: string) {
  return queryKeys.tasks.detail(name)
}

export function useTask(name: string) {
  return useFrappeGetQuery<{ message: TaskDetail }>(
    "setu.api.task.get_task",
    { name },
    taskKey(name)
  )
}

/** The Task's timeline (setu.api.task.get_task_activity). */
export function taskActivityKey(name: string) {
  return queryKeys.tasks.activity(name)
}

/**
 * How many descendant Tasks deletion takes with it, including nested subtasks
 * (setu.api.task.count_subtasks).
 */
export function useSubtaskCount(name: string) {
  return useConfirmCount<{ subtasks: number }>(
    "setu.api.task.count_subtasks",
    { name },
    queryKeys.tasks.subtaskCount(name)
  )
}

/** A Status under its Board column's name: "Working" is "In Progress". */
export function statusTitle(status: string): string {
  return (
    BOARD_COLUMNS.find((column) =>
      (column.statuses as readonly string[]).includes(status)
    )?.title ?? status
  )
}

/** ERPNext's Task priorities, lowest first. */
export const TASK_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const

export type TaskPriority = (typeof TASK_PRIORITIES)[number]

export function isTaskPriority(value: unknown): value is TaskPriority {
  return TASK_PRIORITIES.some((priority) => priority === value)
}

/**
 * The Task Types Envision offers, on ERPNext's own Task.type
 * (setu.api.task.TASK_TYPES), in the picker's order. Every Task is one of
 * them: the server reads a blank or unknown type as Task.
 */
export const TASK_TYPES = ["Task", "Bug"] as const

export type TaskType = (typeof TASK_TYPES)[number]

export const DEFAULT_TASK_TYPE: TaskType = "Task"

export function isTaskType(value: unknown): value is TaskType {
  return TASK_TYPES.some((type) => type === value)
}

/** A type from anything sent: blank or unknown is a Task. */
export function taskTypeOf(value: unknown): TaskType {
  return isTaskType(value) ? value : DEFAULT_TASK_TYPE
}

/**
 * Each type's one quiet icon, the way Status has its dot and Priority its
 * flag: a Task keeps the Task chip's check, a Bug a bug.
 */
export const TASK_TYPE_ICON: Record<TaskType, LucideIcon> = {
  Task: SquareCheckIcon,
  Bug: BugIcon,
}

/** Restrained colours: only a Bug takes the warning red. */
export const TASK_TYPE_CLASS: Record<TaskType, string> = {
  Task: "text-sidebar-primary",
  Bug: "text-destructive",
}

/** Paper colours only the priorities that ask for attention. */
export const PRIORITY_CLASS: Record<TaskPriority, string> = {
  Urgent: "text-destructive",
  High: "text-sidebar-primary",
  Medium: "text-muted-foreground",
  Low: "text-muted-foreground",
}

/** Every Frappe tag on the site; tags are site-wide, not per Project. */
export const TAGS_KEY = queryKeys.tags.list

export interface TagList {
  tags: string[]
  /** Whether this user may delete a tag everywhere (System Managers). */
  can_delete: boolean
}

export function useTags() {
  return useFrappeGetQuery<{ message: TagList }>(
    "setu.api.task.list_tags",
    undefined,
    TAGS_KEY
  )
}

/** Where a tag is, for the confirm before deleting it everywhere. */
export interface TagUsage {
  tasks: number
  /** How many Projects those Tasks are in. */
  projects: number
  /** Other documents Desk put the tag on. */
  others: number
}

export function useTagUsage(tag: string | null) {
  return useFrappeGetQuery<{ message: TagUsage }>(
    "setu.api.task.get_tag_usage",
    tag === null ? undefined : { tag },
    queryKeys.tags.usage(tag ?? ""),
    // Always fresh: the confirm states how many Tasks lose the tag.
    { enabled: tag !== null, staleTime: 0, refetchOnMount: "always" }
  )
}

/**
 * Every query holding Tasks (a Board, My tasks or a Task page), which a tag
 * deleted everywhere has just come off.
 */
export const TASKS_KEYS = queryKeys.tasks.all

/** Column accents from the Paper board's left borders and status markers. */
export const BOARD_PALETTE: KanbanPaletteSwatch[] = [
  { id: "backlog", label: "Backlog", cssVar: "--muted-foreground" },
  { id: "todo", label: "Todo", cssVar: "--muted-foreground" },
  { id: "in-progress", label: "In Progress", cssVar: "--primary" },
  { id: "review", label: "Review", cssVar: "--chart-3" },
  { id: "blocked", label: "Blocked", cssVar: "--destructive" },
  { id: "done", label: "Done", cssVar: "--success" },
  { id: "cancelled", label: "Cancelled", cssVar: "--muted-foreground" },
]

/**
 * What a Task Card shows (Paper: Task Card — Default Clean), with its links
 * already resolved to names. The Board column supplies the Status, so the
 * Card only carries whether the Task is overdue.
 */
export interface TaskCardData {
  id: string
  title: string
  type: TaskType
  priority: TaskPriority | null
  overdue: boolean
  /** ISO days. */
  startDate: string | null
  dueDate: string | null
  milestone: string | null
  module: string | null
  tags: string[]
  assignee: Assignee | null
}

/** Names for the ids a Task links to, from lists the app already loads. */
export interface TaskCardLookups {
  milestones: ReadonlyMap<string, string>
  modules: ReadonlyMap<string, string>
  people: ReadonlyMap<string, Assignee>
}

export const TASK_CARD_RENDERER_ID = "task-card"

/**
 * Whether a Task is late: past its due date and not Completed or Cancelled.
 * Read from the due date, not only ERPNext's Overdue status, because Envision
 * keeps a Task that is in Backlog, In Progress, in Review or Blocked in its column past
 * its due date (setu.api.task.EnvisionTask.update_status); only a Todo Task
 * becomes Overdue.
 */
export function isTaskOverdue(
  status: string,
  dueDate: string | null | undefined,
  today = format(new Date(), "yyyy-MM-dd")
): boolean {
  if (status === "Overdue") return true
  if (status === "Completed" || status === "Cancelled") return false
  return Boolean(dueDate) && dueDate!.slice(0, 10) < today
}

function isoDay(value: string | null): string | null {
  return value ? value.slice(0, 10) : null
}

function taskCard(task: TaskSummary, lookups: TaskCardLookups): KanbanItem {
  const assignee = task.assignees[0] ?? null
  const data: TaskCardData = {
    id: task.name,
    title: task.subject,
    type: taskTypeOf(task.type),
    priority: TASK_PRIORITIES.find((p) => p === task.priority) ?? null,
    // Late is not a column of its own: the Card carries it, whatever column
    // the Task is in.
    overdue: isTaskOverdue(task.status, task.exp_end_date),
    startDate: isoDay(task.exp_start_date),
    dueDate: isoDay(task.exp_end_date),
    milestone: task.envision_milestone
      ? (lookups.milestones.get(task.envision_milestone) ??
        task.envision_milestone)
      : null,
    module: task.envision_module
      ? (lookups.modules.get(task.envision_module) ?? task.envision_module)
      : null,
    tags: (task._user_tags ?? "").split(",").filter(Boolean),
    // Someone the picker leaves out (a disabled user) still shows, by id.
    assignee: assignee
      ? (lookups.people.get(assignee) ?? {
          name: assignee,
          full_name: "",
          user_image: null,
        })
      : null,
  }
  return { id: task.name, rendererId: TASK_CARD_RENDERER_ID, data }
}

/**
 * The section for Tasks with no Module. Module ids are "MOD-#####", so it
 * cannot clash with one.
 */
export const NO_MODULE_SECTION = "no-module"

/** A section's key in the page's state: its column and its swimlane. */
export function sectionKey(columnId: string, swimlaneId: string): string {
  return `${columnId}::${swimlaneId}`
}

/**
 * The Module a Task created from a section gets: "" for No module. Mirrors
 * columnCreateStatus.
 */
export function sectionCreateModule(swimlaneId: string): string {
  return swimlaneId === NO_MODULE_SECTION ? "" : swimlaneId
}

/** Where a Card sits on the Board: its column and, with sections, its section. */
export interface BoardPlace {
  columnId: string
  swimlaneId?: string
}

/**
 * What dragging a Card changes on its Task, as setu.api.task.update_task takes
 * it: the Status of the column it lands in and the Module of the section.
 * Only what changed is sent, so a move never overwrites the other field.
 */
export interface TaskMove {
  status?: BoardStatus
  /** "" for No module. */
  module?: string
}

/**
 * The change a drag from `from` to `to` makes, or null when the Card lands in
 * its own column and section (a reorder, which the Board does not keep).
 * Overdue Tasks share Todo, so a move within Todo leaves the Status alone.
 */
export function taskMove(from: BoardPlace, to: BoardPlace): TaskMove | null {
  const move: TaskMove = {}
  if (to.columnId !== from.columnId) {
    move.status = columnStatus(to.columnId)
  }
  if (to.swimlaneId !== undefined && to.swimlaneId !== from.swimlaneId) {
    move.module = sectionCreateModule(to.swimlaneId)
  }
  return move.status === undefined && move.module === undefined ? null : move
}

/**
 * The Board's Tasks with `move` applied to one, before the server confirms it.
 * The Task goes first, where the list (newest change first) will have it.
 */
export function applyTaskMove<T extends TaskSummary>(
  tasks: T[],
  name: string,
  move: TaskMove
): T[] {
  const task = tasks.find((t) => t.name === name)
  if (!task) return tasks
  const moved: T = {
    ...task,
    ...(move.status !== undefined && { status: move.status }),
    ...(move.module !== undefined && { envision_module: move.module || null }),
  }
  return [moved, ...tasks.filter((t) => t !== task)]
}

/**
 * One move of one Task on a Board cached under `listKey` (a Project's or My
 * tasks): shown at once, saved, and taken back if the save fails. Resolves to
 * whether it was saved.
 *
 * - The move patches only its own Task in the list, on the list as it is now,
 *   so another move still being saved stays put.
 * - A failure puts back only this Task's old Status and Module, unless a
 *   later move has changed them since.
 * - The list is refetched when the last move on it settles (TkDodo,
 *   "Concurrent Optimistic Updates"), and the Task's page, its timeline and
 *   every milestone's progress follow, as a save on the Task's page does.
 * The save answers with the one Task, not the list, so it is kept out of the
 * list's cache.
 */
export function useMoveTask<T extends TaskSummary>(listKey: QueryKey) {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  return React.useCallback(
    async (
      task: T,
      move: TaskMove,
      alsoInvalidate: readonly QueryKey[] = []
    ): Promise<boolean> => {
      const mutationKey = ["tasks", "move", ...listKey]
      const observerKey = { mutationKey, exact: true }
      await queryClient.cancelQueries({ queryKey: listKey })
      const before = queryClient
        .getQueryData<T[]>(listKey)
        ?.find((t) => t.name === task.name)
      queryClient.setQueryData<T[]>(
        listKey,
        (current) => current && applyTaskMove(current, task.name, move)
      )
      const moved = queryClient
        .getQueryData<T[]>(listKey)
        ?.find((t) => t.name === task.name)
      try {
        await queryClient
          .getMutationCache()
          .build(queryClient, {
            mutationKey,
            // Share the inline editor's queue. Different tasks can still move in parallel.
            scope: { id: `task:${task.name}` },
            mutationFn: () =>
              call.post<{ message: TaskDetail }>("setu.api.task.update_task", {
                name: task.name,
                ...move,
              }),
          })
          .execute(undefined)
        void queryClient.invalidateQueries(milestoneProgressFilter)
        void queryClient.invalidateQueries({ queryKey: taskKey(task.name) })
        void queryClient.invalidateQueries({
          queryKey: taskActivityKey(task.name),
        })
        for (const key of alsoInvalidate) {
          void queryClient.invalidateQueries({ queryKey: key })
        }
        return true
      } catch (error) {
        if (before && moved) {
          queryClient.setQueryData<T[]>(listKey, (current) =>
            current?.map((t) =>
              t.name === task.name &&
              t.status === moved.status &&
              t.envision_module === moved.envision_module
                ? {
                    ...t,
                    status: before.status,
                    envision_module: before.envision_module,
                  }
                : t
            )
          )
        }
        toast.error(`“${task.subject}” could not be moved`, {
          description: frappeErrorMessage(error as FrappeError),
        })
        return false
      } finally {
        // This move is no longer pending once its own execute settled.
        if (queryClient.isMutating(observerKey) === 0) {
          void queryClient.invalidateQueries({ queryKey: listKey })
        }
      }
    },
    [call, queryClient, listKey]
  )
}

/**
 * One field edited in place on a Task's row (Paper 09n–09p and the mobile
 * Subtasks list), as setu.api.task.update_task takes it. Only what is sent
 * changes; `due_date: ""` clears it and `assignees: []` unassigns everyone.
 */
export interface TaskFieldPatch {
  status?: BoardStatus
  priority?: TaskPriority
  /** "YYYY-MM-DD", or "" to clear. */
  due_date?: string
  /** Everyone assigned, as user ids. */
  assignees?: string[]
}

function applyFieldPatch<T extends TaskSummary>(
  task: T,
  patch: TaskFieldPatch
): T {
  return {
    ...task,
    ...(patch.status !== undefined && { status: patch.status }),
    ...(patch.priority !== undefined && { priority: patch.priority }),
    ...(patch.due_date !== undefined && {
      exp_end_date: patch.due_date || null,
    }),
    ...(patch.assignees !== undefined && { assignees: patch.assignees }),
  }
}

/**
 * Saves fields of one Task listed under `listKey`: shown at once, saved, and
 * taken back if the save fails, as useMoveTask does for a drag.
 *
 * - Saves to one Task run one after another (a mutation `scope`), so two
 *   quick edits, each sending the whole assignee list, land in order.
 * - The cache is patched before anything is awaited, so a second click
 *   builds on the first.
 * - A failure puts back only the fields it changed, and only where they
 *   still hold what it set; a later save that worked stays.
 * - The list is refetched when the last save on it settles (TkDodo,
 *   "Concurrent Optimistic Updates").
 * Resolves to whether it was saved.
 */
/** `listKey` must keep its identity across renders (memoize it). */
export function useUpdateTaskField<T extends TaskSummary>(listKey: QueryKey) {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  return React.useCallback(
    async (task: T, patch: TaskFieldPatch): Promise<boolean> => {
      const mutationKey = ["tasks", "update", ...listKey]
      const before = queryClient
        .getQueryData<T[]>(listKey)
        ?.find((t) => t.name === task.name)
      queryClient.setQueryData<T[]>(listKey, (current) =>
        current?.map((t) =>
          t.name === task.name ? applyFieldPatch(t, patch) : t
        )
      )
      const patched = queryClient
        .getQueryData<T[]>(listKey)
        ?.find((t) => t.name === task.name)
      void queryClient.cancelQueries({ queryKey: listKey })
      try {
        await queryClient
          .getMutationCache()
          .build(queryClient, {
            mutationKey,
            scope: { id: `task:${task.name}` },
            mutationFn: () =>
              call.post<{ message: TaskDetail }>("setu.api.task.update_task", {
                name: task.name,
                ...patch,
              }),
          })
          .execute(undefined)
        if (patch.status !== undefined || patch.due_date !== undefined) {
          void queryClient.invalidateQueries(milestoneProgressFilter)
        }
        void queryClient.invalidateQueries({ queryKey: taskKey(task.name) })
        void queryClient.invalidateQueries({
          queryKey: taskActivityKey(task.name),
        })
        return true
      } catch (error) {
        if (before && patched) {
          const fields = PATCH_FIELDS.filter(
            (field) => field.patch in patch
          ).map((field) => field.task)
          queryClient.setQueryData<T[]>(listKey, (current) =>
            current?.map((t) => {
              if (t.name !== task.name) return t
              const restored = { ...t }
              for (const field of fields) {
                if (t[field] === patched[field]) {
                  Object.assign(restored, { [field]: before[field] })
                }
              }
              return restored
            })
          )
        }
        toast.error(`“${task.subject}” could not be saved`, {
          description: frappeErrorMessage(error as FrappeError),
        })
        return false
      } finally {
        if (queryClient.isMutating({ mutationKey, exact: true }) === 0) {
          void queryClient.invalidateQueries({ queryKey: listKey })
        }
      }
    },
    [call, queryClient, listKey]
  )
}

/** Each patch field and the TaskSummary field it changes. */
const PATCH_FIELDS = [
  { patch: "status", task: "status" },
  { patch: "priority", task: "priority" },
  { patch: "due_date", task: "exp_end_date" },
  { patch: "assignees", task: "assignees" },
] as const satisfies readonly {
  patch: keyof TaskFieldPatch
  task: keyof TaskSummary
}[]

/** What the user last did to a section, and whether it was empty then. */
export interface SectionOverride {
  collapsed: boolean
  wasEmpty: boolean
}

/** What the Board remembers until reload. */
export interface BoardView {
  collapsedColumns: ReadonlySet<string>
  sections: ReadonlyMap<string, SectionOverride>
}

/**
 * Whether a section shows collapsed. Empty sections start collapsed and ones
 * with cards start open; the user's last choice wins, except one made while
 * the section was empty, which is dropped once a Task arrives so it opens.
 */
function sectionCollapsed(
  override: SectionOverride | undefined,
  count: number
): boolean {
  if (override && !(override.wasEmpty && count > 0)) return override.collapsed
  return count === 0
}

/**
 * The Board's columns with each Task under its Status and, when the Project
 * has Modules, in its Module's section. "No module" comes first, then the
 * Modules in the order given. A Task whose Module is not listed (deleted in
 * Desk) lands in No module rather than disappearing.
 */
export function toBoardData(
  tasks: TaskSummary[],
  modules: readonly Pick<Module, "name" | "module_name">[],
  view: BoardView,
  lookups: TaskCardLookups
): KanbanData {
  const known = new Set(modules.map((m) => m.name))
  return laneBoardData(
    tasks,
    modules.length === 0
      ? undefined
      : [
          { id: NO_MODULE_SECTION, title: "No module" },
          ...modules.map((m) => ({ id: m.name, title: m.module_name })),
        ],
    (task) => {
      const module = task.envision_module
      return module && known.has(module) ? module : NO_MODULE_SECTION
    },
    view,
    lookups
  )
}

/**
 * My tasks' Board (Paper: My Tasks 05): the same columns, with a row for each
 * Project in the order given instead of a section for each Module.
 */
export function toProjectRowsData(
  tasks: MyTask[],
  projects: readonly { name: string; project_name: string }[],
  view: BoardView,
  lookups: TaskCardLookups
): KanbanData {
  return laneBoardData(
    tasks,
    projects.length === 0
      ? undefined
      : projects.map((p) => ({ id: p.name, title: p.project_name })),
    (task) => task.project,
    view,
    lookups
  )
}

/**
 * The columns with each Task under its Status and, given `swimlanes`, in the
 * one `laneOf` names. Each section starts collapsed when empty (BoardView).
 */
function laneBoardData<T extends TaskSummary>(
  tasks: T[],
  swimlanes: { id: string; title: string }[] | undefined,
  laneOf: (task: T) => string,
  view: BoardView,
  lookups: TaskCardLookups
): KanbanData {
  return {
    ...(swimlanes && { swimlanes }),
    columns: BOARD_COLUMNS.map((column) => {
      const items = tasks
        .filter((task) =>
          (column.statuses as readonly string[]).includes(task.status)
        )
        .map((task) => {
          const card = taskCard(task, lookups)
          if (!swimlanes) return card
          return { ...card, swimlaneId: laneOf(task) }
        })
      const base = {
        id: column.id,
        title: column.title,
        color: column.color,
        allowAdd: column.canCreate,
        collapsed: view.collapsedColumns.has(column.id),
        items,
      }
      if (!swimlanes) return base
      return {
        ...base,
        collapsedSwimlanes: swimlanes
          .filter((lane) =>
            sectionCollapsed(
              view.sections.get(sectionKey(column.id, lane.id)),
              items.filter((item) => item.swimlaneId === lane.id).length
            )
          )
          .map((lane) => lane.id),
      }
    }),
  }
}

/**
 * The section overrides after the board reports `next` (from KanbanBoard's
 * onChange): each section whose collapsed state differs between `current` and
 * `next` is recorded with its new state and whether it was empty. Returns
 * `sections` itself when nothing changed, so a React state setter bails out.
 */
export function nextSectionOverrides(
  current: KanbanData,
  next: KanbanData,
  sections: ReadonlyMap<string, SectionOverride>
): ReadonlyMap<string, SectionOverride> {
  let result: Map<string, SectionOverride> | null = null
  for (const column of next.columns) {
    const before = new Set(
      current.columns.find((c) => c.id === column.id)?.collapsedSwimlanes
    )
    const after = new Set(column.collapsedSwimlanes)
    for (const lane of next.swimlanes ?? []) {
      const collapsed = after.has(lane.id)
      if (collapsed === before.has(lane.id)) continue
      result ??= new Map(sections)
      result.set(sectionKey(column.id, lane.id), {
        collapsed,
        wasEmpty: !column.items.some((item) => item.swimlaneId === lane.id),
      })
    }
  }
  return result ?? sections
}
