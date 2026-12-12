import * as React from "react"
import { useSelector } from "@tanstack/react-form"
import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { type PublishTarget } from "@/components/github/publish-dialog"
import { type StopSyncTarget } from "@/components/github/stop-sync-dialog"
import { useGitHubTagConfirm } from "@/components/github/use-github-tag-confirm"
import { ProjectHeader } from "@/components/project-header"
import { SaveIndicator, UnsavedEditsDialog } from "@/components/record-detail"
import { RecordPlaceholder } from "@/components/record-placeholder"
import {
  prepareTask,
  taskValues,
  type TaskValues,
} from "@/components/tasks/form"
import { TaskActions } from "@/components/tasks/task-actions"
import {
  TaskActivityLog,
  TaskComments,
  TaskReadOnly,
} from "@/components/tasks/task-detail"
import { TaskGitHubPanel } from "@/components/tasks/task-github"
import { SubtasksSection } from "@/components/tasks/subtasks-section"
import { TaskForm } from "@/components/tasks/task-form"
import { refusedReason, toastRefusal, useAutosaveForm } from "@/lib/autosave"
import { useCommand, useScope, useScopeStack } from "@/lib/commands"
import { frappeErrorMessage, isNotAvailableError } from "@/lib/frappe-error"
import { useFrappeDoc, useFrappePost, useInvalidate } from "@/lib/frappe-query"
import {
  hasSyncTag,
  isActiveLink,
  syncTagUnavailable,
  taskGitHubKey,
  useTaskGitHub,
} from "@/lib/github"
import { useMarkRecordRead } from "@/lib/inbox"
import { milestoneProgressFilter } from "@/lib/milestones"
import {
  MY_TASKS_KEY,
  TAGS_KEY,
  descendantsOf,
  projectTasksKey,
  taskActivityKey,
  taskKey,
  useProjectTasks,
  useTask,
  type TaskDetail,
} from "@/lib/tasks"

// Paper: 09 — Task Detail (card clicked): the title, the description and the
// activity in a centred column, the properties in a rail on the right. Every
// edit saves on its own (lib/autosave); there is no Save. Opened from a Card
// on the Board; the Board is the sibling index route, so Back (or
// "Tasks" in the breadcrumb) returns to it as it was left.
export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/tasks/$task"
)({
  component: TaskPage,
})

/** The fields typed into: a refused one keeps the text. */
const TASK_TYPED: (keyof TaskValues)[] = ["subject", "description"]

/** The fields as the page names them, for the toast a refusal shows. */
const TASK_LABELS: Record<keyof TaskValues, string> = {
  subject: "Title",
  description: "Description",
  start_date: "Start date",
  due_date: "Due date",
  status: "Status",
  priority: "Priority",
  type: "Type",
  assignees: "Assignees",
  milestone: "Milestone",
  module: "Module",
  tags: "Tags",
  parent_task: "Parent",
}

function TaskPage() {
  const { name, task: taskName } = Route.useParams()
  // Opening it marks its Inbox items read (lib/inbox.ts).
  useMarkRecordRead("task", taskName)
  const queryClient = useQueryClient()
  const { data: project } = useFrappeDoc<{ project_name?: string }>(
    "Project",
    name
  )
  const { data, error, isLoading } = useTask(taskName)
  // A Task of another project under this project's URL is not "here".
  const task =
    data?.message && data.message.project === name ? data.message : undefined
  const projectName = project?.project_name ?? task?.project_name ?? name

  if (task) {
    // Keyed so another Task starts a fresh form, save queue and composer.
    return (
      <TaskScreen
        key={task.name}
        project={name}
        task={task}
        projectName={projectName}
        replaceTask={async (next) =>
          queryClient.setQueryData(taskKey(next.name), { message: next })
        }
      />
    )
  }

  return (
    <>
      <ProjectHeader
        name={name}
        projectName={projectName}
        section="Tasks"
        page={{ title: taskName, sectionTo: "/projects/$name" }}
      />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <RecordPlaceholder loading={isLoading || (!data && !error)} withId>
          {error && !isNotAvailableError(error)
            ? frappeErrorMessage(error)
            : "This task doesn't exist in this project."}
        </RecordPlaceholder>
      </main>
    </>
  )
}

function TaskScreen({
  project,
  task,
  projectName,
  replaceTask,
}: {
  project: string
  task: TaskDetail
  projectName: string
  replaceTask: (next: TaskDetail) => Promise<unknown>
}) {
  const revalidate = useInvalidate()
  const [expanded, setExpanded] = React.useState(false)
  const update = useFrappePost<{ message: TaskDetail }>(
    "setu.api.task.update_task"
  )

  // The form starts from the saved Task. An edit sends only the fields that
  // differ from it, since the server leaves every field it is not sent alone,
  // so a save here never undoes what someone changed in Desk meanwhile.
  const saved = React.useMemo(() => taskValues(task), [task])
  const autosave = useAutosaveForm({
    saved,
    // Saving the description stores and prunes its images, so it waits for
    // its Save button.
    manual: ["description"],
    typed: TASK_TYPED,
    onRefused: toastRefusal(TASK_LABELS, TASK_TYPED),
    prepare: prepareTask,
    save: async (changes) => {
      // The form's `type` is update_task's `task_type`, which shadows no builtin.
      const { type, ...rest } = changes
      const response = await update.call({
        name: task.name,
        ...rest,
        ...(type !== undefined && { task_type: type }),
      })
      await replaceTask(response.message)
      // The Board shows every property; a milestone's progress follows its
      // Tasks' Statuses; the timeline logs the change; a new tag joins the
      // site's list; My tasks lists the Tasks assigned to the signed-in user.
      void revalidate(projectTasksKey(project))
      void revalidate(milestoneProgressFilter)
      void revalidate(taskActivityKey(task.name))
      // A tag can publish it, and a synced field queues a sync to GitHub.
      void revalidate(taskGitHubKey(task.name))
      if (changes.tags) void revalidate(TAGS_KEY)
      if (changes.assignees) void revalidate(MY_TASKS_KEY)
      return taskValues(response.message)
    },
  })
  const { form, flush } = autosave

  // Adding the github tag publishes the Task when its Project syncs, so it
  // asks first (components/github/publish-dialog). Until the Task's GitHub
  // state has loaded, it asks without knowing the repository.
  const github = useTaskGitHub(task.name)
  const liveTags = useSelector(form.store, (state) => state.values.tags)
  const liveParent = useSelector(
    form.store,
    (state) => state.values.parent_task
  )
  const liveParentGitHub = useTaskGitHub(
    liveParent && liveParent !== (task.parent_task ?? "") ? liveParent : null
  )
  const publicImagesOnly = Boolean(
    task.requires_public_images ||
    github.data?.message.requires_public_images ||
    hasSyncTag(liveTags) ||
    liveParentGitHub.data?.message.requires_public_images
  )

  const { data: projectTasks } = useProjectTasks(project)
  const publishTarget = React.useMemo<PublishTarget | null>(() => {
    const view = github.data?.message
    if (!view) return { repository: null, subtasks: 0 }
    // A Completed Task publishes once reopened, not when tagged.
    if (
      view.link ||
      !view.eligible ||
      !view.route.sync_enabled ||
      task.status === "Completed"
    ) {
      return null
    }
    return {
      repository: view.route.repository,
      subtasks: projectTasks ? descendantsOf(projectTasks, task.name).size : 0,
    }
  }, [github.data, projectTasks, task.name, task.status])
  // Removing the last sync label from a linked Task unlinks it and its
  // Subtasks for good (components/github/stop-sync-dialog), so it asks first.
  const stopSyncTarget = React.useMemo<StopSyncTarget | null>(() => {
    const link = github.data?.message.link
    if (!link || !isActiveLink(link.state)) return null
    return {
      issueNumber: link.issue_number,
      subtasks: projectTasks ? descendantsOf(projectTasks, task.name).size : 0,
    }
  }, [github.data, projectTasks, task.name])
  const { confirmTags, dialog: publishDialog } = useGitHubTagConfirm(
    publishTarget,
    { stopSync: stopSyncTarget }
  )
  const githubView = github.data?.message
  const tagUnavailableReason = React.useCallback(
    (tag: string) => syncTagUnavailable(tag, githubView),
    [githubView]
  )

  // Every Task this page opens has a Board column, Cancelled included
  // (setu.api.task.task_doc refuses templates), so it is edited as any other.
  const canWrite = task.can_write
  useScope("task")
  // In the Subtasks' inline row the same keys open Create subtask instead.
  const addingSubtask = useScopeStack().includes("subtask-row")
  useCommand("task.toggleDescription", () => setExpanded((value) => !value), {
    enabled: canWrite && !addingSubtask,
  })
  useCommand("task.collapseDescription", () => setExpanded(false), {
    enabled: expanded,
  })
  // ⌘↵ in the comment box posts the comment; it does not save the page.
  const inComment = useScopeStack().includes("task-comment")
  useCommand("task.save", () => void autosave.saveAll(), {
    enabled: canWrite && !inComment,
  })

  // 09k: the Subtasks between the description and the comments.
  const footer = (
    <>
      <SubtasksSection
        project={project}
        projectName={projectName}
        task={task}
        canAdd={canWrite}
      />
      <TaskComments task={task} publicImagesOnly={publicImagesOnly} />
    </>
  )
  const activity = (
    <>
      <TaskGitHubPanel task={task.name} project={project} />
      <TaskActivityLog task={task} />
    </>
  )

  return (
    <>
      <ProjectHeader
        name={project}
        projectName={projectName}
        section="Tasks"
        page={{
          title: task.subject,
          id: task.name,
          sectionTo: "/projects/$name",
        }}
        ancestors={task.ancestors}
      >
        <TaskActions
          project={project}
          task={task}
          canDelete={task.can_delete}
        />
      </ProjectHeader>
      <main className="flex min-h-0 flex-1 flex-col">
        {canWrite ? (
          <TaskForm
            form={form}
            task={task}
            project={project}
            listeners={autosave.listeners}
            confirmTags={confirmTags}
            tagUnavailableReason={tagUnavailableReason}
            descriptionSave={{
              dirty: autosave.manualPending,
              error: autosave.manualPending
                ? (autosave.fieldErrors.description ?? null)
                : null,
              onSave: autosave.saveAll,
              onDiscard: autosave.discard,
            }}
            descriptionRevision={autosave.replaced.description ?? 0}
            descriptionConflict={
              autosave.conflicts.includes("description")
                ? (choice) => autosave.resolveConflicts(choice, ["description"])
                : null
            }
            fieldErrors={autosave.fieldErrors}
            indicator={
              <SaveIndicator
                status={autosave.status}
                error={autosave.error}
                savedAt={autosave.savedAt}
                onRetry={() => void flush()}
                onResolve={(choice) => autosave.resolveConflicts(choice)}
              />
            }
            expanded={expanded}
            onExpand={() => setExpanded(true)}
            onCollapse={() => setExpanded(false)}
            onSubmit={() => void flush()}
            publicImagesOnly={publicImagesOnly}
            footer={footer}
            activity={activity}
          />
        ) : (
          <TaskReadOnly
            task={task}
            project={project}
            footer={footer}
            activity={activity}
          />
        )}
      </main>
      <UnsavedEditsDialog
        leaving={autosave.leaving}
        record={task.subject}
        reason={
          autosave.error ?? refusedReason(autosave.fieldErrors, TASK_TYPED)
        }
        saving={autosave.status === "saving"}
        conflict={autosave.status === "conflict"}
        description={autosave.manualPending}
      />
      {publishDialog}
    </>
  )
}
