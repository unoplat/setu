import * as React from "react"
import { Link, useLinkProps, useNavigate } from "@tanstack/react-router"
import {
  EllipsisIcon,
  FlagIcon,
  LinkIcon,
  SquareArrowOutUpRightIcon,
} from "lucide-react"
import { toast } from "sonner"

import type { CheckboxOptionProps } from "@/components/data-table/types"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { formatShortDay } from "@/lib/milestones"
import {
  boardColumnOf,
  isBoardColumnId,
  isTaskOverdue,
  isTaskPriority,
  PRIORITY_CLASS,
} from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { LinkedTaskEditContext } from "./linked-task-editing"
import type { LinkedTask } from "./linked-task-filters"
import {
  AssigneePicker,
  DuePicker,
  PriorityPicker,
  StatusPicker,
} from "./task-field-pickers"
import { TaskStatusBadge, TaskStatusIcon } from "./task-status-badge"
import { TaskTypeIcon } from "./task-type"

/**
 * What the linked tasks table (Paper 07f, 06f) draws in its cells and in its
 * Status and Priority filter options, kept apart from the column and filter
 * definitions so those modules export no components.
 */

interface TaskRef {
  /** The Project's name (its id). */
  project: string
  /** The Task's id, TASK-2026-00010. */
  name: string
  subject: string
}

/**
 * The ID over the subject, opening the Task. A real link, so ⌘-click and the
 * keyboard work; its `::after` stretches over the row, which the table marks
 * `relative` (as milestone-link.tsx does).
 * https://tanstack.com/router/latest/docs/framework/react/guide/navigation
 */
export function LinkedTaskLink({ project, name, subject }: TaskRef) {
  return (
    <Link
      to="/projects/$name/tasks/$task"
      params={{ name: project, task: name }}
      className="flex min-w-0 flex-col outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      <span className="font-mono text-meta text-muted-foreground">{name}</span>
      <span className="line-clamp-1 text-sm/5 font-medium">{subject}</span>
    </Link>
  )
}

/** The flag in PRIORITY_CLASS's colour, then the name; Low's is quiet too. */
export function PriorityLabel({ priority }: { priority: string | null }) {
  if (!isTaskPriority(priority)) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <span className="flex items-center gap-1.5">
      <FlagIcon className={cn("size-3 shrink-0", PRIORITY_CLASS[priority])} />
      <span
        className={cn(
          "text-compact",
          priority === "Low" && "text-muted-foreground"
        )}
      >
        {priority}
      </span>
    </span>
  )
}

/**
 * The row's ⋯ menu: open the Task, or copy its address. It sits above the
 * row's stretched link (`relative z-10`) so it gets its own clicks.
 * https://base-ui.com/react/components/menu
 */
export function LinkedTaskActions({ project, name, subject }: TaskRef) {
  const navigate = useNavigate()
  const params = { name: project, task: name }
  // The router's own href for the Task, basepath included.
  const { href } = useLinkProps({ to: "/projects/$name/tasks/$task", params })

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative z-10 max-md:size-11"
            aria-label={`Actions for ${subject}`}
          />
        }
      >
        <EllipsisIcon className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem
          onClick={() =>
            void navigate({ to: "/projects/$name/tasks/$task", params })
          }
        >
          <SquareArrowOutUpRightIcon />
          Open task
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copyLink(href)}>
          <LinkIcon />
          Copy link
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Copies the absolute address of `href`, as task-actions.tsx does. */
async function copyLink(href: string | undefined) {
  try {
    await navigator.clipboard.writeText(
      new URL(href ?? "", window.location.origin).href
    )
    toast.success("Link copied")
  } catch {
    toast.error("The link could not be copied.")
  }
}

/** A Status filter option: the column's icon, then its title (Paper 06g). */
export function StatusOption({ value, label }: CheckboxOptionProps) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {isBoardColumnId(value) ? <TaskStatusIcon column={value} /> : null}
      <span className="truncate">{label}</span>
    </span>
  )
}

/** A Type filter option: its icon, then its name. */
export function TypeOption({ value, label }: CheckboxOptionProps) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TaskTypeIcon type={String(value)} decorative className="size-3" />
      <span className="truncate">{label}</span>
    </span>
  )
}

/** A Priority filter option: its flag, coloured as the table's, then its name. */
export function PriorityOption({ value, label }: CheckboxOptionProps) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {isTaskPriority(value) ? (
        <FlagIcon className={cn("size-3 shrink-0", PRIORITY_CLASS[value])} />
      ) : null}
      <span className="truncate">{label}</span>
    </span>
  )
}

/**
 * The value as a quiet button over the row's stretched link: a box shows on
 * hover, and a ring while its menu is open (Paper 09n). The box bleeds into
 * the cell's padding, so its cap is the cell plus both negative margins; a
 * caller that changes `-mx-*` changes the cap with it.
 */
function CellTrigger({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "relative z-10 -mx-1.5 flex h-7 max-w-[calc(100%+--spacing(3))] min-w-0 items-center gap-1.5 rounded-md border border-transparent px-1.5 text-start outline-none hover:border-border hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:border-sidebar-primary data-popup-open:bg-sidebar-primary/10 max-md:h-11",
        className
      )}
      {...props}
    />
  )
}

export function StatusCell({ task }: { task: LinkedTask }) {
  const editing = React.useContext(LinkedTaskEditContext)
  const column = boardColumnOf(task.status)
  const badge = column ? (
    <TaskStatusBadge column={column} />
  ) : (
    <span className="text-muted-foreground">{task.status}</span>
  )
  if (!editing) return badge
  return (
    <StatusPicker
      mobile={editing.isMobile}
      status={task.status}
      subject={task.subject}
      onChange={(status) => editing.save(task, { status })}
      trigger={
        <CellTrigger
          aria-label={`Status: ${task.status}. Change`}
          className="-mx-1 max-w-[calc(100%+--spacing(2))] px-1 hover:bg-transparent"
        >
          {badge}
        </CellTrigger>
      }
    />
  )
}

export function PriorityCell({ task }: { task: LinkedTask }) {
  const editing = React.useContext(LinkedTaskEditContext)
  const label = <PriorityLabel priority={task.priority} />
  if (!editing) return label
  return (
    <PriorityPicker
      mobile={editing.isMobile}
      priority={task.priority}
      subject={task.subject}
      onChange={(priority) => editing.save(task, { priority })}
      trigger={
        <CellTrigger
          aria-label={`Priority: ${task.priority ?? "none"}. Change`}
        >
          {label}
        </CellTrigger>
      }
    />
  )
}

export function AssigneeCell({ task }: { task: LinkedTask }) {
  const editing = React.useContext(LinkedTaskEditContext)
  const { assignee } = task
  const more = task.assignees.length - 1
  const content = assignee ? (
    <span className="flex min-w-0 items-center gap-2">
      <AssigneeAvatar person={assignee} />
      <span className="truncate text-sm/5">
        {assignee.full_name || assignee.name}
      </span>
      {more > 0 ? (
        <span className="shrink-0 text-xs text-muted-foreground">+{more}</span>
      ) : null}
    </span>
  ) : editing ? (
    <span className="flex items-center gap-2 text-muted-foreground">
      <span className="size-5.5 shrink-0 rounded-full border border-dashed border-input" />
      Assign
    </span>
  ) : (
    <span className="text-muted-foreground">Unassigned</span>
  )
  if (!editing) return content
  return (
    <AssigneePicker
      mobile={editing.isMobile}
      project={task.project}
      value={task.assignees}
      subject={task.subject}
      onChange={(assignees) => editing.save(task, { assignees })}
      trigger={
        <CellTrigger aria-label="Assignees. Change">{content}</CellTrigger>
      }
    />
  )
}

export function DueCell({ task }: { task: LinkedTask }) {
  const editing = React.useContext(LinkedTaskEditContext)
  const due = task.exp_end_date?.slice(0, 10) ?? ""
  const content = due ? (
    <span
      className={cn(
        "text-sm/5 whitespace-nowrap",
        isTaskOverdue(task.status, due) && "text-destructive"
      )}
    >
      {formatShortDay(due)}
    </span>
  ) : (
    <span className="text-muted-foreground">{editing ? "Due" : "—"}</span>
  )
  if (!editing) return content
  return (
    <DuePicker
      mobile={editing.isMobile}
      value={due}
      subject={task.subject}
      maxDate={editing.maxDue}
      onChange={(due_date) => editing.save(task, { due_date })}
      trigger={
        <CellTrigger aria-label={`Due date: ${due || "none"}. Change`}>
          {content}
        </CellTrigger>
      }
    />
  )
}
