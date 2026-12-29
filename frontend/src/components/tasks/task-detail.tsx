import * as React from "react"
import { Link } from "@tanstack/react-router"
import { CornerLeftUpIcon, FlagIcon, LayoutGridIcon } from "lucide-react"

import {
  DatesProperty,
  PersonValue,
  Property,
  ReadOnlyDescription,
} from "@/components/detail-properties"
import {
  RecordActivityLog,
  RecordComments,
  type ActivitySource,
} from "@/components/record-activity"
import {
  DetailLayout,
  KindRow,
  RailGroup,
  DETAIL_BODY_CLASS,
  DetailHead,
  RailEnd,
} from "@/components/record-detail"
import { taskGitHubKey } from "@/lib/github"
import { dueHint, formatShortDay, useMilestones } from "@/lib/milestones"
import { useModules } from "@/lib/modules"
import {
  BOARD_COLUMNS,
  BOARD_PALETTE,
  directParent,
  isTaskOverdue,
  projectTasksKey,
  PRIORITY_CLASS,
  TASK_PRIORITIES,
  taskActivityKey,
  taskKey,
  taskTypeOf,
  type TaskAncestor,
  type TaskDetail,
} from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { TagChip } from "./tags-combobox"
import { StatusRing } from "./task-selects"
import { TaskTypeIcon } from "./task-type"

const TASK_ACTIVITY: ActivitySource = {
  doctype: "Task",
  method: "setu.api.task.get_task_activity",
  commentMethod: "setu.api.task.add_task_comment",
  updateCommentMethod: "setu.api.task.update_task_comment",
  deleteCommentMethod: "setu.api.task.delete_task_comment",
  key: taskActivityKey,
  dataKeys: (name, project) => [
    taskKey(name),
    taskGitHubKey(name),
    ...(project ? [projectTasksKey(project)] : []),
  ],
  commentScope: "task-comment",
  commentCommand: "task.comment",
  createdLabel: "this task",
}

/** 09's Comments, closing the content column under the description. */
export function TaskComments({
  task,
  publicImagesOnly = false,
}: {
  task: TaskDetail
  publicImagesOnly?: boolean
}) {
  return (
    <RecordComments
      record={task.name}
      project={task.project}
      source={TASK_ACTIVITY}
      publicImagesOnly={publicImagesOnly}
      // Task comments sync with the Issue's: only what GitHub draws.
      flavour="github"
    />
  )
}

/** 09's Activity, closing the rail under the Tags. */
export function TaskActivityLog({ task }: { task: TaskDetail }) {
  return <RecordActivityLog record={task.name} source={TASK_ACTIVITY} />
}

/**
 * 09's type chip (Task or Bug) and the Task's ID, above the title, and
 * on a Subtask 09l's "Subtask of …", opening the parent.
 */
export function TaskKind({
  name,
  type,
  project,
  parent,
}: {
  name: string
  /** The Task's type; blank or unknown reads as Task. */
  type: string | null | undefined
  /** The Project's name (its id), for the parent's URL. */
  project: string
  /** The direct parent, on a Subtask. */
  parent?: TaskAncestor
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex h-5.5 shrink-0 items-center gap-1 rounded-sm border px-2 text-xs font-medium">
        <TaskTypeIcon type={type} decorative className="size-3" />
        {taskTypeOf(type)}
      </span>
      <span className="shrink-0 font-mono text-xs text-muted-foreground">
        {name}
      </span>
      {parent ? (
        <Link
          to="/projects/$name/tasks/$task"
          params={{ name: project, task: parent.name }}
          className="flex h-5.5 min-w-0 items-center gap-1 rounded-sm bg-muted px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <CornerLeftUpIcon className="size-3 shrink-0" />
          <span className="truncate">Subtask of {parent.subject}</span>
        </Link>
      ) : null}
    </div>
  )
}

/**
 * "Overdue" beside the Status of a Task past its due date and not done. A
 * Todo Task's status becomes Overdue (shown as Todo); one in Backlog, In
 * Progress, in Review or Blocked keeps its status, so the due date decides (isTaskOverdue).
 */
export function OverdueNote({
  status,
  dueDate,
}: {
  status: string
  dueDate: string | null
}) {
  return isTaskOverdue(status, dueDate) ? (
    <span className="text-xs font-medium text-destructive">Overdue</span>
  ) : null
}

/** A linked record as a plain value: its icon and name, or `emptyLabel`. */
function LinkValue({
  icon,
  label,
  emptyLabel,
}: {
  icon: React.ReactNode
  label: string | null
  emptyLabel: string
}) {
  return label ? (
    <>
      <span className="flex shrink-0 text-muted-foreground [&_svg]:size-3.5">
        {icon}
      </span>
      <span className="wrap-anywhere">{label}</span>
    </>
  ) : (
    <span className="text-muted-foreground">{emptyLabel}</span>
  )
}

/** 09 for someone who may read the Task but not edit it. */
export function TaskReadOnly({
  task,
  project,
  footer,
  activity,
}: {
  task: TaskDetail
  /** The Project's name (its id). */
  project: string
  /** What follows the description in the content column: the comments. */
  footer: React.ReactNode
  /** What closes the rail: the activity log. */
  activity: React.ReactNode
}) {
  const notSet = <span className="text-muted-foreground">Not set</span>
  const { data: milestones } = useMilestones(project)
  const { data: modules } = useModules(project)
  const milestone = task.milestone
    ? (milestones?.message.find((m) => m.name === task.milestone)?.subject ??
      task.milestone)
    : null
  const module = task.module
    ? (modules?.message.find((m) => m.name === task.module)?.module_name ??
      task.module)
    : null
  const column = BOARD_COLUMNS.find((c) =>
    (c.statuses as readonly string[]).includes(task.status)
  )
  const color = BOARD_PALETTE.find((s) => s.id === column?.color)?.cssVar
  const priority = TASK_PRIORITIES.find((p) => p === task.priority)

  return (
    <DetailLayout
      rail={
        <>
          <RailGroup label="Properties">
            <dl className="flex flex-col">
              <Property label="Type" plain>
                <TaskTypeIcon type={task.type} decorative />
                {taskTypeOf(task.type)}
              </Property>
              <Property label="Status" plain>
                <StatusRing color={color} />
                {column?.title ?? task.status}
                <OverdueNote status={task.status} dueDate={task.due_date} />
              </Property>
              <Property label="Priority" plain>
                {priority ? (
                  <>
                    <FlagIcon
                      className={cn(
                        "size-3.5 shrink-0",
                        PRIORITY_CLASS[priority]
                      )}
                    />
                    {priority}
                  </>
                ) : (
                  notSet
                )}
              </Property>
              <Property label="Assignees" plain>
                {task.assignees.length ? (
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5">
                    {task.assignees.map((person) => (
                      <span
                        key={person.name}
                        className="flex min-w-0 items-center gap-2"
                      >
                        <PersonValue person={person} emptyLabel="Unassigned" />
                      </span>
                    ))}
                  </span>
                ) : (
                  <PersonValue person={null} emptyLabel="Unassigned" />
                )}
              </Property>
            </dl>
          </RailGroup>

          <RailGroup>
            <dl className="flex flex-col">
              <Property label="Parent" plain>
                <LinkValue
                  icon={<CornerLeftUpIcon />}
                  label={directParent(task)?.subject ?? null}
                  emptyLabel="No parent"
                />
              </Property>
              <DatesProperty
                plain
                start={
                  task.start_date ? formatShortDay(task.start_date) : notSet
                }
                due={task.due_date ? formatShortDay(task.due_date) : notSet}
                hint={
                  task.due_date &&
                  task.status !== "Completed" &&
                  task.status !== "Cancelled"
                    ? dueHint(task.due_date)
                    : null
                }
              />
              <Property label="Milestone" plain>
                <LinkValue
                  icon={<FlagIcon />}
                  label={milestone}
                  emptyLabel="No milestone"
                />
              </Property>
              <Property label="Module" plain>
                <LinkValue
                  icon={<LayoutGridIcon />}
                  label={module}
                  emptyLabel="No module"
                />
              </Property>
            </dl>
          </RailGroup>

          <RailGroup className="gap-2.5">
            <h2 className="text-compact text-muted-foreground">Tags</h2>
            {task.tags.length ? (
              <div className="flex flex-wrap gap-1.5">
                {task.tags.map((tag) => (
                  <TagChip key={tag} tag={tag} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No tags</p>
            )}
          </RailGroup>

          <RailEnd>{activity}</RailEnd>
        </>
      }
    >
      <div className={DETAIL_BODY_CLASS}>
        <DetailHead>
          <KindRow>
            <TaskKind
              name={task.name}
              type={task.type}
              project={project}
              parent={directParent(task)}
            />
          </KindRow>
          <h1 className="text-3xl/9 font-semibold tracking-tight max-md:text-2xl/8">
            {task.subject}
          </h1>
        </DetailHead>
        <ReadOnlyDescription value={task.description} flavour="github" />
      </div>
      {footer}
    </DetailLayout>
  )
}
