import { formOptions } from "@tanstack/react-form"

import {
  DEFAULT_TASK_TYPE,
  TASK_PRIORITIES,
  boardStatus,
  taskTypeOf,
  type BoardStatus,
  type TaskDetail,
  type TaskPriority,
  type TaskType,
} from "@/lib/tasks"

export { submitOnce, useAppForm, withForm } from "@/lib/form"
export { validateDateOrder, visibleError } from "@/components/milestones/form"

/**
 * A new Task's fields, as the Create Task panel (Paper 03) keeps them. Dates
 * are ISO days and the pickers keep ids, the shapes setu.api.task.create_task
 * takes, so nothing is converted on the way out.
 */

export interface TaskValues {
  subject: string
  /** The rich text editor's HTML, or "" when nothing was written. */
  description: string
  /** "YYYY-MM-DD", or "" when unset. */
  start_date: string
  due_date: string
  /** Create Task offers only the CreateStatus ones (StatusSelect `creating`). */
  status: BoardStatus
  priority: TaskPriority
  /** Story, Task or Bug: ERPNext's Task.type. */
  type: TaskType
  /**
   * Frappe user ids, [] for nobody. Kept sorted where it is saved and
   * compared (sortedAssignees), so the order never reads as an edit.
   */
  assignees: string[]
  /** A milestone Task's name, or "" for none. */
  milestone: string
  /** An Envision Module's name, or "" for none. */
  module: string
  tags: string[]
  /** The Task it is a Subtask of, or "" for a top-level Task. */
  parent_task: string
}

export const EMPTY_TASK: TaskValues = {
  subject: "",
  description: "",
  start_date: "",
  due_date: "",
  status: "Open",
  // ERPNext's own default for a new Task.
  priority: "Medium",
  type: DEFAULT_TASK_TYPE,
  assignees: [],
  milestone: "",
  module: "",
  tags: [],
  parent_task: "",
}

export const createTaskFormOptions = formOptions({
  defaultValues: EMPTY_TASK,
})

/** A Task's subject is a 140-character field. */
export const TASK_TITLE_MAX_LENGTH = 140

export function validateTaskTitle(value: string): string | undefined {
  const title = value.trim()
  if (!title) return "Give the task a title."
  if (title.length > TASK_TITLE_MAX_LENGTH) {
    return `Title can be at most ${TASK_TITLE_MAX_LENGTH} characters.`
  }
  return undefined
}

/**
 * Whether Create is on, and why not: a fresh form reports `canSubmit` true,
 * so the title is checked here without showing its error early (as the
 * milestone panel does).
 */
export type CreateState = "creating" | "incomplete" | "invalid" | "ready"

export function createState(input: {
  subject: string
  canSubmit: boolean
  submitting: boolean
}): CreateState {
  if (input.submitting) return "creating"
  if (!input.subject.trim()) return "incomplete"
  return input.canSubmit ? "ready" : "invalid"
}

export const MISSING_TITLE = "A task title is required."

/**
 * Guardrail "Unsaved draft": closing with a title or a description asks
 * first; the pickers alone are a few clicks to redo.
 */
export function hasDraft(values: TaskValues): boolean {
  return (
    values.subject.trim() !== "" ||
    (values.description.trim() !== "" && !isStoryTemplate(values.description))
  )
}

/**
 * What picking Story on Create Task writes into an empty description: the
 * four headings a Story is planned under, each with a short prompt. Only
 * ever written over nothing, and taken out again if the type changes while
 * it is still exactly this, so it never costs anyone a word they typed.
 */
export const STORY_TEMPLATE = [
  "<h3>UX</h3>",
  "<p>Who this is for, and what they see and do.</p>",
  "<h3>System Design</h3>",
  "<p>The parts that change, and how they fit together.</p>",
  "<h3>PRD</h3>",
  "<p>The problem, the goal, and what is out of scope.</p>",
  "<h3>Acceptance Criteria</h3>",
  "<ul><li><p>Given …, when …, then …</p></li></ul>",
].join("")

export function isStoryTemplate(description: string): boolean {
  return description === STORY_TEMPLATE
}

/**
 * The description after the type changes from `from` to `to`: the Story
 * template over an empty description, nothing for an untouched template
 * leaving Story, otherwise unchanged (null).
 */
export function descriptionForType(
  description: string,
  from: TaskType,
  to: TaskType
): string | null {
  if (to === "Story" && description.trim() === "") return STORY_TEMPLATE
  if (from === "Story" && to !== "Story" && isStoryTemplate(description))
    return ""
  return null
}

/**
 * A saved Task as the Task page's form holds it (Paper 09). Only called for
 * a Task on the Board, whose Status has a column; Overdue reads as Todo.
 */
export function taskValues(task: TaskDetail): TaskValues {
  return {
    subject: task.subject,
    description: task.description,
    start_date: task.start_date ?? "",
    due_date: task.due_date ?? "",
    status: boardStatus(task.status) ?? "Open",
    priority: TASK_PRIORITIES.find((p) => p === task.priority) ?? "Medium",
    type: taskTypeOf(task.type),
    assignees: sortedAssignees(task.assignees.map((person) => person.name)),
    milestone: task.milestone ?? "",
    module: task.module ?? "",
    tags: task.tags,
    parent_task: task.parent_task ?? "",
  }
}

/**
 * A Task's values as they are saved and compared: the title trimmed, and the
 * assignees as a set. update_task takes `assignees` as everyone assigned, so
 * it is sent only when someone was added or removed.
 */
export function prepareTask(values: TaskValues): TaskValues {
  return {
    ...values,
    subject: values.subject.trim(),
    assignees: sortedAssignees(values.assignees),
  }
}

/** Assignees in one fixed order, so two lists of the same people are equal. */
function sortedAssignees(assignees: string[]): string[] {
  return [...assignees].sort()
}
