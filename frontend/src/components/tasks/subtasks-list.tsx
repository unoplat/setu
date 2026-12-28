import * as React from "react"
import { Link } from "@tanstack/react-router"
import {
  CalendarIcon,
  CheckIcon,
  FlagIcon,
  ListFilterIcon,
  UserIcon,
} from "lucide-react"

import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { useAssignees, type Assignee } from "@/lib/assignees"
import { formatShortDay } from "@/lib/milestones"
import {
  BOARD_COLUMNS,
  boardColumnOf,
  isTaskOverdue,
  isTaskPriority,
  PRIORITY_CLASS,
  type BoardColumnId,
  type TaskFieldPatch,
  type TaskSummary,
} from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { useLinkedTaskEditing } from "./linked-task-editing"
import {
  AssigneePicker,
  DuePicker,
  PriorityPicker,
  StatusPicker,
} from "./task-field-pickers"
import { TaskStatusIcon } from "./task-status-badge"

// Paper "Proposed · Subtasks" 1–3 (mobile-views): on a phone the Subtasks are
// a list, not the table, so the whole title shows. The status circle and the
// Priority, Due and Assignee chips each open their own sheet and save at
// once; the title opens the Subtask.

export function SubtasksList({
  project,
  tasks,
  canEdit,
  maxDue,
  statusFilter,
}: {
  project: string
  tasks: TaskSummary[]
  canEdit: boolean
  maxDue?: string
  /** The Board columns shown; empty shows every one. */
  statusFilter: readonly BoardColumnId[]
}) {
  const editing = useLinkedTaskEditing(project, canEdit, maxDue)
  const { data } = useAssignees(project)
  const people = React.useMemo(
    () => new Map((data?.message ?? []).map((p) => [p.name, p])),
    [data]
  )
  const shown = React.useMemo(() => {
    const list = statusFilter.length
      ? tasks.filter((task) => {
          const column = boardColumnOf(task.status)
          return column !== undefined && statusFilter.includes(column)
        })
      : tasks
    // Open work first, by soonest due; Done and Cancelled last.
    return [...list].sort((a, b) => rank(a) - rank(b) || byDue(a, b))
  }, [tasks, statusFilter])

  if (shown.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-input px-4 py-5 text-center text-compact text-muted-foreground">
        No subtasks match this filter.
      </p>
    )
  }

  return (
    <ul className="flex flex-col border-t">
      {shown.map((task) => (
        <MobileTaskRow
          key={task.name}
          project={project}
          task={task}
          people={people}
          save={editing?.save}
          maxDue={maxDue}
          mobile={editing?.isMobile ?? true}
        />
      ))}
    </ul>
  )
}

function rank(task: TaskSummary): number {
  return task.status === "Completed" || task.status === "Cancelled" ? 1 : 0
}

function byDue(a: TaskSummary, b: TaskSummary): number {
  const x = a.exp_end_date ?? "9999"
  const y = b.exp_end_date ?? "9999"
  return x.localeCompare(y)
}

const CHIP =
  "flex h-8 min-w-0 items-center gap-1.5 rounded-lg bg-muted px-2.5 text-compact text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"

/** Shared by subtasks and the denser, paged list on milestones. */
export function MobileTaskRow({
  project,
  task,
  people,
  save,
  maxDue,
  mobile,
  compact = false,
}: {
  project: string
  task: TaskSummary
  people: ReadonlyMap<string, Assignee>
  save: ((task: TaskSummary, patch: TaskFieldPatch) => void) | undefined
  maxDue?: string
  mobile: boolean
  compact?: boolean
}) {
  const column = boardColumnOf(task.status)
  const closed = task.status === "Completed" || task.status === "Cancelled"
  const due = task.exp_end_date?.slice(0, 10) ?? ""
  const overdue = isTaskOverdue(task.status, due)
  const first = task.assignees[0]
  const person: Assignee | undefined = first
    ? (people.get(first) ?? { name: first, full_name: "", user_image: null })
    : undefined
  const editable = Boolean(save)
  // Editable values are buttons that say what they change; read-only ones
  // are plain text.
  const Chip = editable ? "button" : "span"
  const chipClass = cn(
    CHIP,
    compact && "h-7 gap-1.25 px-2.25",
    editable && "max-md:min-h-11"
  )
  const chipProps = (label: string) =>
    editable
      ? { type: "button" as const, "aria-label": `${label}. Change` }
      : {}

  const statusButton = (
    <Chip
      {...chipProps(`Status: ${task.status}`)}
      className="-m-2.5 flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {compact && column === "done" ? (
        <span
          aria-hidden="true"
          className="flex size-5.5 items-center justify-center rounded-full bg-success text-background"
        >
          <CheckIcon className="size-3.25" strokeWidth={3} />
        </span>
      ) : (
        <TaskStatusIcon column={column ?? "todo"} className="size-5.5" />
      )}
      {editable ? null : <span className="sr-only">{task.status}</span>}
    </Chip>
  )

  const priorityChip = (
    <Chip
      {...chipProps(`Priority: ${task.priority ?? "none"}`)}
      className={chipClass}
    >
      <FlagIcon
        className={cn(
          "size-3.5 shrink-0",
          isTaskPriority(task.priority)
            ? PRIORITY_CLASS[task.priority]
            : "text-muted-foreground"
        )}
      />
      {task.priority ?? "Priority"}
    </Chip>
  )

  const dueChip = (
    <Chip
      {...chipProps(`Due date: ${due || "none"}`)}
      className={cn(
        chipClass,
        overdue && "text-destructive",
        !due && "text-muted-foreground"
      )}
    >
      <CalendarIcon className="size-3.5 shrink-0" />
      {due ? formatShortDay(due) : editable ? "Set due" : "No due date"}
      {overdue ? <span className="sr-only"> (overdue)</span> : null}
    </Chip>
  )

  const more = task.assignees.length - 1
  const assigneeChip = (
    <Chip
      {...chipProps("Assignees")}
      className={cn(
        chipClass,
        person
          ? "rounded-full ps-1"
          : "border border-dashed border-input bg-transparent text-muted-foreground"
      )}
    >
      {person ? (
        <>
          <AssigneeAvatar person={person} />
          <span className="truncate">
            {(person.full_name || person.name).split(" ")[0]}
          </span>
          {more > 0 ? (
            <span className="text-muted-foreground">+{more}</span>
          ) : null}
        </>
      ) : (
        <>
          <UserIcon className="size-3.5 shrink-0" />
          {editable ? "Assign" : "Unassigned"}
        </>
      )}
    </Chip>
  )

  return (
    <li className={cn("flex gap-3 border-b", compact ? "py-2.75" : "py-3.5")}>
      <div className="pt-0.5">
        {save ? (
          <StatusPicker
            mobile={mobile}
            status={task.status}
            subject={task.subject}
            onChange={(status) => save(task, { status })}
            trigger={statusButton}
          />
        ) : (
          statusButton
        )}
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          compact ? "gap-2" : "gap-2.5"
        )}
      >
        <Link
          to="/projects/$name/tasks/$task"
          params={{ name: project, task: task.name }}
          className="flex min-w-0 flex-col gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="font-mono text-meta text-muted-foreground">
            {task.name}
          </span>
          <span
            className={cn(
              "text-subtitle font-medium wrap-anywhere",
              compact ? "leading-5.25" : "line-clamp-2",
              closed && "text-muted-foreground",
              closed &&
                (!compact || task.status === "Cancelled") &&
                "line-through"
            )}
          >
            {task.subject}
          </span>
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          {save ? (
            <>
              <PriorityPicker
                mobile={mobile}
                priority={task.priority}
                subject={task.subject}
                onChange={(priority) => save(task, { priority })}
                trigger={priorityChip}
              />
              <DuePicker
                mobile={mobile}
                value={due}
                subject={task.subject}
                maxDate={maxDue}
                onChange={(due_date) => save(task, { due_date })}
                trigger={dueChip}
              />
              <AssigneePicker
                mobile={mobile}
                project={project}
                value={task.assignees}
                subject={task.subject}
                onChange={(assignees) => save(task, { assignees })}
                trigger={assigneeChip}
              />
            </>
          ) : (
            <>
              {priorityChip}
              {dueChip}
              {assigneeChip}
            </>
          )}
        </div>
      </div>
    </li>
  )
}

/** The header's progress: one segment per counted Subtask, Done ones lit. */
export function SubtaskProgress({
  total,
  done,
}: {
  total: number
  done: number
}) {
  if (total === 0) return null
  // Past 12 segments a continuous bar reads better than slivers.
  if (total > 12) {
    return (
      <Progress
        value={(done / total) * 100}
        aria-label="Subtasks done"
        aria-valuetext={`${done} of ${total} done`}
      />
    )
  }
  return (
    <div
      className="flex h-1 gap-0.75"
      role="img"
      aria-label={`${done} of ${total} subtasks done`}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            "flex-1 rounded-full",
            index < done ? "bg-success" : "bg-muted"
          )}
        />
      ))}
    </div>
  )
}

/** The header's filter button: which Statuses the list shows. */
export function SubtaskStatusFilter({
  value,
  onChange,
}: {
  value: readonly BoardColumnId[]
  onChange: (value: BoardColumnId[]) => void
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
      <DrawerTrigger
        render={
          <Button
            variant={value.length > 0 ? "secondary" : "outline"}
            size="icon-touch"
            aria-label={
              value.length
                ? `Filter subtasks (${value.length} on)`
                : "Filter subtasks"
            }
          />
        }
      >
        <ListFilterIcon />
      </DrawerTrigger>
      <DrawerContent>
        <div className="flex shrink-0 items-center justify-between px-5 pt-2 pb-3">
          <DrawerTitle>Show subtasks in</DrawerTitle>
          <Button
            variant="ghost"
            size="sm"
            disabled={value.length === 0}
            onClick={() => onChange([])}
          >
            Show all
          </Button>
        </div>
        <div className="flex flex-col gap-px px-2 pb-safe-bottom">
          <div
            role="group"
            aria-label="Statuses"
            className="flex flex-col gap-px pb-4"
          >
            {BOARD_COLUMNS.map((column) => {
              const on = value.includes(column.id)
              return (
                <button
                  key={column.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onChange(
                      on
                        ? value.filter((id) => id !== column.id)
                        : [...value, column.id]
                    )
                  }
                  className={cn(
                    "flex h-12 items-center gap-3 rounded-xl px-3 text-start text-subtitle outline-none hover:bg-muted focus-visible:bg-muted",
                    on && "bg-muted"
                  )}
                >
                  <TaskStatusIcon column={column.id} className="size-4" />
                  {column.title}
                  {on ? (
                    <span className="ms-auto text-compact text-sidebar-primary">
                      Shown
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
