import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { MilestoneActions } from "@/components/milestones/milestone-actions"
import {
  milestoneValues,
  prepareMilestone,
  type MilestoneValues,
} from "@/components/milestones/form"
import {
  MilestoneActivityLog,
  MilestoneReadOnly,
  MilestoneSections,
} from "@/components/milestones/milestone-detail"
import { MilestoneForm } from "@/components/milestones/milestone-form"
import { ProjectHeader } from "@/components/project-header"
import { SaveIndicator, UnsavedEditsDialog } from "@/components/record-detail"
import { RecordPlaceholder } from "@/components/record-placeholder"
import { refusedReason, toastRefusal, useAutosaveForm } from "@/lib/autosave"
import { useCommand, useScope, useScopeStack } from "@/lib/commands"
import { frappeErrorMessage, isNotAvailableError } from "@/lib/frappe-error"
import { useFrappeDoc, useFrappePost, useInvalidate } from "@/lib/frappe-query"
import { useMarkRecordRead } from "@/lib/inbox"
import {
  milestoneActivityKey,
  milestoneKey,
  milestonesKey,
  useMilestone,
  type MilestoneDetail,
} from "@/lib/milestones"

// Paper: 06d — Milestone Detail (row clicked): the title, the description, the
// linked tasks and the activity in a centred column, the properties in a rail
// on the right. Every edit saves on its own (lib/autosave); there is no Save.
// Opened from the title in the milestones table; the list is
// the sibling index route, so Back returns to it with its filters in the URL.
export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/milestones/$milestone"
)({
  component: MilestonePage,
})

/** The fields typed into: a refused one keeps the text. */
const MILESTONE_TYPED: (keyof MilestoneValues)[] = ["subject", "description"]

/** The fields as the page names them, for the toast a refusal shows. */
const MILESTONE_LABELS: Record<keyof MilestoneValues, string> = {
  subject: "Title",
  description: "Description",
  start_date: "Start date",
  due_date: "Due date",
  assignee: "Assignee",
}

function MilestonePage() {
  const { name, milestone: milestoneName } = Route.useParams()
  // Opening it marks its Inbox items read (lib/inbox.ts).
  useMarkRecordRead("milestone", milestoneName)
  const { data: project } = useFrappeDoc<{ project_name?: string }>(
    "Project",
    name
  )
  const queryClient = useQueryClient()
  const { data, error, isLoading } = useMilestone(milestoneName)
  // A milestone of another project under this project's URL is not "here".
  const milestone =
    data?.message && data.message.project === name ? data.message : undefined
  const projectName = project?.project_name ?? milestone?.project_name ?? name

  if (milestone) {
    // Keyed so another milestone starts a fresh form, save queue and composer.
    return (
      <MilestoneScreen
        key={milestone.name}
        project={name}
        milestone={milestone}
        projectName={projectName}
        replaceMilestone={async (next) =>
          queryClient.setQueryData(milestoneKey(next.name), { message: next })
        }
      />
    )
  }

  return (
    <>
      <ProjectHeader
        name={name}
        projectName={projectName}
        section="Milestones"
        page={{ title: milestoneName, sectionTo: "/projects/$name/milestones" }}
      />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <RecordPlaceholder loading={isLoading || (!data && !error)} withId>
          {error && !isNotAvailableError(error)
            ? frappeErrorMessage(error)
            : "This milestone doesn't exist in this project."}
        </RecordPlaceholder>
      </main>
    </>
  )
}

function MilestoneScreen({
  project,
  milestone,
  projectName,
  replaceMilestone,
}: {
  project: string
  milestone: MilestoneDetail
  projectName: string
  replaceMilestone: (next: MilestoneDetail) => Promise<unknown>
}) {
  const revalidate = useInvalidate()
  const [expanded, setExpanded] = React.useState(false)
  const update = useFrappePost<{ message: MilestoneDetail }>(
    "setu.api.milestone.update_milestone"
  )

  // The form starts from the saved milestone. An edit sends only the fields
  // that differ from it, since the server leaves every field it is not sent
  // alone, so a save here never undoes what someone changed in Desk meanwhile.
  const saved = React.useMemo(() => milestoneValues(milestone), [milestone])
  const autosave = useAutosaveForm({
    saved,
    // Saving the description stores and prunes its images, so it waits for
    // its Save button.
    manual: ["description"],
    typed: MILESTONE_TYPED,
    onRefused: toastRefusal(MILESTONE_LABELS, MILESTONE_TYPED),
    prepare: prepareMilestone,
    save: async (changes) => {
      const response = await update.call({ name: milestone.name, ...changes })
      await replaceMilestone(response.message)
      // The list shows the title, dates and assignee; the timeline logs the
      // assignment.
      void revalidate(milestonesKey(project))
      void revalidate(milestoneActivityKey(milestone.name))
      return milestoneValues(response.message)
    },
  })
  const { form, flush } = autosave

  const canWrite = milestone.can_write
  useScope("milestone")
  useCommand(
    "milestone.toggleDescription",
    () => setExpanded((value) => !value),
    { enabled: canWrite }
  )
  useCommand("milestone.collapseDescription", () => setExpanded(false), {
    enabled: expanded,
  })
  // ⌘↵ in the comment box posts the comment; it does not save the page.
  const inComment = useScopeStack().includes("milestone-comment")
  useCommand("milestone.save", () => void autosave.saveAll(), {
    enabled: canWrite && !inComment,
  })

  const footer = (
    <MilestoneSections
      milestone={milestone}
      project={project}
      projectName={projectName}
    />
  )
  const activity = <MilestoneActivityLog milestone={milestone} />

  return (
    <>
      <ProjectHeader
        name={project}
        projectName={projectName}
        section="Milestones"
        page={{
          title: milestone.subject,
          id: milestone.name,
          sectionTo: "/projects/$name/milestones",
        }}
      >
        <MilestoneActions
          project={project}
          milestone={milestone}
          canDelete={milestone.can_delete}
        />
      </ProjectHeader>
      <main className="flex min-h-0 flex-1 flex-col">
        {canWrite ? (
          <MilestoneForm
            form={form}
            milestone={milestone}
            projectName={projectName}
            listeners={autosave.listeners}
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
            footer={footer}
            activity={activity}
          />
        ) : (
          <MilestoneReadOnly
            milestone={milestone}
            projectName={projectName}
            footer={footer}
            activity={activity}
          />
        )}
      </main>
      <UnsavedEditsDialog
        leaving={autosave.leaving}
        record={milestone.subject}
        reason={
          autosave.error ?? refusedReason(autosave.fieldErrors, MILESTONE_TYPED)
        }
        saving={autosave.status === "saving"}
        conflict={autosave.status === "conflict"}
        description={autosave.manualPending}
      />
    </>
  )
}
