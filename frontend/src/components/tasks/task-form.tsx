import * as React from "react"
import { useStore } from "@tanstack/react-form"
import { FlagIcon, LayoutGridIcon } from "lucide-react"

import { DatesProperty, Property } from "@/components/detail-properties"
import {
  applyTags,
  type ConfirmTags,
} from "@/components/github/use-github-tag-confirm"
import { DatePicker } from "@/components/milestones/date-picker"
import { FieldError } from "@/components/ui/field"
import {
  type DescriptionSave,
  DescriptionField,
  DetailLayout,
  KindRow,
  RailGroup,
  TitleInput,
  DETAIL_BODY_CLASS,
  DetailHead,
  RailEnd,
} from "@/components/record-detail"
import type { AutosaveListeners, ConflictChoice } from "@/lib/autosave"
import { EDIT_ON_GITHUB_MESSAGE } from "@/lib/github"
import { dueHint, formatDay, useMilestones } from "@/lib/milestones"
import { useModules } from "@/lib/modules"
import {
  directParent,
  useProjectTasks,
  useSubtasks,
  type TaskDetail,
} from "@/lib/tasks"

import {
  createTaskFormOptions,
  validateDateOrder,
  validateTaskTitle,
  visibleError,
  withForm,
} from "./form"
import { AssigneesCombobox } from "./assignees-combobox"
import { LinkCombobox } from "./link-combobox"
import { ParentTaskCombobox } from "./parent-task-combobox"
import { OverdueNote, TaskKind } from "./task-detail"
import { PrioritySelect, StatusSelect } from "./task-selects"
import { TaskTypeSelect } from "./task-type"
import { TagsCombobox } from "./tags-combobox"

// Paper: 09 — Task Detail (card clicked), editable. The title and the
// description are the page; every other property is a picker in the rail.
// There is no Save: each field's `listeners` send its edit (lib/autosave), a
// picker at once and typing after a pause.

export const TaskForm = withForm({
  ...createTaskFormOptions,
  props: {
    task: {} as TaskDetail,
    project: "",
    listeners: {} as AutosaveListeners,
    /** A tags change, which adding `github` may first confirm. */
    confirmTags: applyTags as ConfirmTags,
    /** Why a tag can't be added to this Task (lib/github, syncTagUnavailable). */
    tagUnavailableReason: undefined as
      | ((tag: string) => string | null)
      | undefined,
    /** The description's Save button: it is not autosaved. */
    descriptionSave: {} as DescriptionSave,
    /** Moves when the description was replaced from outside. */
    descriptionRevision: 0,
    /** Set while the description was changed elsewhere as it was written. */
    descriptionConflict: null as ((choice: ConflictChoice) => void) | null,
    /** How the edits are doing, shown beside the Task's chip. */
    indicator: null as React.ReactNode,
    /** Per field, why the server refused its last edit. */
    fieldErrors: {} as Partial<Record<string, string>>,
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    /** Enter in the title: save now. */
    onSubmit: () => {},
    /** Disallow private image uploads (GitHub-synced tasks and subtasks). */
    publicImagesOnly: false,
    /** What follows the description in the content column: the comments. */
    footer: null as React.ReactNode,
    /** What closes the rail: the activity log. */
    activity: null as React.ReactNode,
  },
  render: function TaskFormView({
    form,
    task,
    project,
    listeners,
    confirmTags,
    tagUnavailableReason,
    descriptionSave,
    descriptionRevision,
    descriptionConflict,
    indicator,
    fieldErrors,
    expanded,
    onExpand,
    onCollapse,
    onSubmit,
    publicImagesOnly,
    footer,
    activity,
  }) {
    const startDate = useStore(form.store, (s) => s.values.start_date)
    const dueDate = useStore(form.store, (s) => s.values.due_date)
    const taskStatus = useStore(form.store, (s) => s.values.status)
    // The chip above the title follows the picker at once.
    const liveType = useStore(form.store, (s) => s.values.type)
    // A Done or Cancelled Task is no longer due, so it gets no due hint.
    const closed = taskStatus === "Completed" || taskStatus === "Cancelled"
    // The date order is checked on the start date; the rail shows it under
    // the pair.
    const datesFormError = useStore(form.store, (s) =>
      s.fieldMeta.start_date ? visibleError(s.fieldMeta.start_date) : undefined
    )
    const datesError =
      datesFormError ?? fieldErrors.due_date ?? fieldErrors.start_date

    // Done waits for the Subtasks (setu.api.task.check_no_open_subtasks), and
    // a Subtask is due by its parent's due date (check_parent_due_date); both
    // lists are already loaded for the Board and the Subtasks section.
    const subtasks = useSubtasks(project, task.name)
    const openSubtasks = subtasks.tasks.filter(
      (subtask) =>
        subtask.status !== "Completed" && subtask.status !== "Cancelled"
    ).length
    const statusUnavailable = openSubtasks
      ? {
          Completed:
            openSubtasks === 1
              ? "1 open subtask"
              : `${openSubtasks} open subtasks`,
        }
      : undefined
    const liveParent = useStore(form.store, (s) => s.values.parent_task)
    const { data: projectTasks } = useProjectTasks(project)
    const parentDue =
      (liveParent
        ? projectTasks
            ?.find((candidate) => candidate.name === liveParent)
            ?.exp_end_date?.slice(0, 10)
        : undefined) || undefined

    // The same lists the Board and Create Task load, so nothing new is fetched.
    const milestones = useMilestones(project)
    const modules = useModules(project)
    const milestoneOptions = React.useMemo(
      () =>
        (milestones.data?.message ?? []).map((milestone) => ({
          value: milestone.name,
          label: milestone.subject,
          detail: milestone.due_date
            ? `Due ${formatDay(milestone.due_date)}`
            : "No due date",
        })),
      [milestones.data]
    )
    const moduleOptions = React.useMemo(
      () =>
        (modules.data?.message ?? []).map((module) => ({
          value: module.name,
          label: module.module_name,
          detail: module.lead
            ? `Lead · ${module.lead.full_name || module.lead.name}`
            : "No lead",
        })),
      [modules.data]
    )

    return (
      <DetailLayout
        rail={
          <>
            <RailGroup label="Properties">
              <dl className="flex flex-col">
                <Property
                  label="Type"
                  htmlFor="task-type"
                  error={fieldErrors.type}
                >
                  <form.Field name="type" listeners={listeners.picked}>
                    {(field) => (
                      <TaskTypeSelect
                        id="task-type"
                        variant="inline"
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </form.Field>
                </Property>
                <Property
                  label="Status"
                  htmlFor="task-status"
                  error={fieldErrors.status}
                >
                  <form.Field name="status" listeners={listeners.picked}>
                    {(field) => (
                      <StatusSelect
                        id="task-status"
                        variant="inline"
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        unavailable={statusUnavailable}
                      />
                    )}
                  </form.Field>
                  <OverdueNote status={task.status} dueDate={task.due_date} />
                </Property>
                <Property
                  label="Priority"
                  htmlFor="task-priority"
                  error={fieldErrors.priority}
                >
                  <form.Field name="priority" listeners={listeners.picked}>
                    {(field) => (
                      <PrioritySelect
                        id="task-priority"
                        variant="inline"
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </form.Field>
                </Property>
                <Property
                  label="Assignees"
                  htmlFor="task-assignees"
                  error={fieldErrors.assignees}
                >
                  <form.Field name="assignees" listeners={listeners.picked}>
                    {(field) => (
                      <AssigneesCombobox
                        id="task-assignees"
                        project={project}
                        variant="inline"
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        current={task.assignees}
                      />
                    )}
                  </form.Field>
                </Property>
              </dl>
            </RailGroup>

            <RailGroup>
              <dl className="flex flex-col">
                <Property
                  label="Parent"
                  htmlFor="task-parent"
                  error={fieldErrors.parent_task}
                >
                  <form.Field name="parent_task" listeners={listeners.picked}>
                    {(field) => (
                      <ParentTaskCombobox
                        id="task-parent"
                        variant="inline"
                        project={project}
                        task={task.name}
                        status={taskStatus}
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </form.Field>
                </Property>
                <DatesProperty
                  error={datesError}
                  hint={dueDate && !closed ? dueHint(dueDate) : null}
                  start={
                    <form.Field
                      name="start_date"
                      listeners={listeners.picked}
                      validators={{
                        // Re-checked whenever either date changes, and
                        // reported against the start date, as on Create Task.
                        onChangeListenTo: ["due_date"],
                        onChange: ({ value, fieldApi }) =>
                          validateDateOrder(
                            value,
                            fieldApi.form.getFieldValue("due_date")
                          ),
                      }}
                    >
                      {(field) => (
                        <DatePicker
                          id="task-start-date"
                          variant="range"
                          label="Start date"
                          placeholder="Start"
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          invalid={Boolean(datesError)}
                          defaultMonth={dueDate}
                          maxDate={dueDate}
                        />
                      )}
                    </form.Field>
                  }
                  due={
                    <form.Field name="due_date" listeners={listeners.picked}>
                      {(field) => (
                        <DatePicker
                          id="task-due-date"
                          variant="range"
                          label="Due date"
                          placeholder="Due"
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          defaultMonth={startDate || parentDue}
                          minDate={startDate}
                          maxDate={parentDue}
                        />
                      )}
                    </form.Field>
                  }
                />
                <Property
                  label="Milestone"
                  htmlFor="task-milestone"
                  error={fieldErrors.milestone}
                >
                  <form.Field name="milestone" listeners={listeners.picked}>
                    {(field) => (
                      <LinkCombobox
                        id="task-milestone"
                        variant="inline"
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        options={milestoneOptions}
                        loading={milestones.isLoading}
                        icon={<FlagIcon />}
                        noneLabel="No milestone"
                        searchPlaceholder="Search milestones"
                        emptyText="No milestone matches."
                        footer="New milestones are made from the Milestones page."
                      />
                    )}
                  </form.Field>
                </Property>
                <Property
                  label="Module"
                  htmlFor="task-module"
                  error={fieldErrors.module}
                >
                  <form.Field name="module" listeners={listeners.picked}>
                    {(field) => (
                      <LinkCombobox
                        id="task-module"
                        variant="inline"
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        options={moduleOptions}
                        loading={modules.isLoading}
                        icon={<LayoutGridIcon />}
                        noneLabel="No module"
                        searchPlaceholder="Search modules"
                        emptyText="No module matches."
                        footer="New modules are made from the Modules page."
                      />
                    )}
                  </form.Field>
                </Property>
              </dl>
            </RailGroup>

            <RailGroup className="gap-1.5">
              <label
                htmlFor="task-tags"
                className="text-compact text-muted-foreground"
              >
                Tags
              </label>
              <div className="-mx-2">
                <form.Field name="tags" listeners={listeners.picked}>
                  {(field) => (
                    <TagsCombobox
                      id="task-tags"
                      variant="inline"
                      value={field.state.value}
                      unavailableReason={tagUnavailableReason}
                      onChange={(next) =>
                        confirmTags(field.state.value, next, field.handleChange)
                      }
                      onBlur={field.handleBlur}
                    />
                  )}
                </form.Field>
              </div>
              {fieldErrors.tags ? (
                <FieldError className="text-xs">{fieldErrors.tags}</FieldError>
              ) : null}
            </RailGroup>

            <RailEnd>{activity}</RailEnd>
          </>
        }
      >
        <form
          noValidate
          aria-label="Task"
          className={DETAIL_BODY_CLASS}
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            // Some of the editor package's controls are plain <button>s, which
            // default to type="submit" inside a form.
            const { submitter } = event.nativeEvent as SubmitEvent
            if (submitter?.closest(".envision-rte")) return
            onSubmit()
          }}
        >
          <DetailHead>
            <KindRow indicator={indicator}>
              <TaskKind
                name={task.name}
                type={liveType}
                project={project}
                parent={directParent(task)}
              />
            </KindRow>
            <form.Field
              name="subject"
              listeners={listeners.typed}
              validators={{
                onChange: ({ value }) => validateTaskTitle(value),
              }}
            >
              {(field) => (
                <TitleInput
                  id="task-title"
                  name="subject"
                  label="Task title"
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                  error={visibleError(field.state.meta) ?? fieldErrors.subject}
                />
              )}
            </form.Field>
          </DetailHead>

          <form.Field name="description">
            {(field) => (
              <DescriptionField
                value={field.state.value}
                revision={descriptionRevision}
                conflict={descriptionConflict}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                expanded={expanded}
                onExpand={onExpand}
                onCollapse={onCollapse}
                label="Task description"
                subtitle={`${task.subject} · ${liveType}`}
                toggleCommand="task.toggleDescription"
                collapseCommand="task.collapseDescription"
                saveCommand="task.save"
                save={descriptionSave}
                publicImagesOnly={publicImagesOnly}
                flavour="github"
                readOnlyReason={
                  task.description_edit_on_github
                    ? EDIT_ON_GITHUB_MESSAGE
                    : null
                }
              />
            )}
          </form.Field>
        </form>
        {footer}
      </DetailLayout>
    )
  },
})
