import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Navigate, createFileRoute } from "@tanstack/react-router"
import { toast } from "sonner"

import {
  moduleValues,
  prepareModule,
  type ModuleValues,
} from "@/components/modules/form"
import { ModuleActions } from "@/components/modules/module-actions"
import {
  ModuleActivityLog,
  ModuleReadOnly,
  ModuleSections,
} from "@/components/modules/module-detail"
import { ModuleForm } from "@/components/modules/module-form"
import { ProjectHeader } from "@/components/project-header"
import { SaveIndicator, UnsavedEditsDialog } from "@/components/record-detail"
import { RecordPlaceholder } from "@/components/record-placeholder"
import { refusedReason, toastRefusal, useAutosaveForm } from "@/lib/autosave"
import { useCommand, useScope, useScopeStack } from "@/lib/commands"
import { frappeErrorMessage, isNotAvailableError } from "@/lib/frappe-error"
import { useFrappeDoc, useFrappePost, useInvalidate } from "@/lib/frappe-query"
import { useMarkRecordRead } from "@/lib/inbox"
import {
  moduleActivityKey,
  moduleKey,
  modulesKey,
  useModule,
  type ModuleDetail,
} from "@/lib/modules"

// Paper: 07d — Module Detail (row clicked): the name, the description, the
// module's tasks and the activity in a centred column, the properties in a
// rail on the right. Every edit saves on its own (lib/autosave); there is no
// Save. Opened from the name in the modules table; the list is
// the sibling index route, so Back returns to it with its filters in the URL.
export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/modules/$module"
)({
  component: ModulePage,
})

/** The fields typed into: a refused one keeps the text. */
const MODULE_TYPED: (keyof ModuleValues)[] = ["module_name", "description"]

/** The fields as the page names them, for the toast a refusal shows. */
const MODULE_LABELS: Record<keyof ModuleValues, string> = {
  module_name: "Name",
  description: "Description",
  lead: "Lead",
  project: "Project",
}

function ModulePage() {
  const { name, module: moduleName } = Route.useParams()
  // Opening it marks its Inbox items read (lib/inbox.ts).
  useMarkRecordRead("module", moduleName)
  const { data: project } = useFrappeDoc<{ project_name?: string }>(
    "Project",
    name
  )
  const queryClient = useQueryClient()
  const { data, error, isLoading } = useModule(moduleName)
  const module = data?.message
  const projectName = project?.project_name ?? module?.project_name ?? name

  // A module moved to another project (from here, or a link from before the
  // move) opens under the project it is in now.
  if (module && module.project !== name) {
    return (
      <Navigate
        to="/projects/$name/modules/$module"
        params={{ name: module.project, module: module.name }}
        replace
      />
    )
  }

  if (module) {
    // Keyed so another module starts a fresh form, save queue and composer.
    return (
      <ModuleScreen
        key={module.name}
        project={name}
        module={module}
        projectName={projectName}
        replaceModule={async (next) =>
          queryClient.setQueryData(moduleKey(next.name), { message: next })
        }
      />
    )
  }

  return (
    <>
      <ProjectHeader
        name={name}
        projectName={projectName}
        section="Modules"
        page={{ title: moduleName, sectionTo: "/projects/$name/modules" }}
      />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <RecordPlaceholder loading={isLoading || (!data && !error)}>
          {error && !isNotAvailableError(error)
            ? frappeErrorMessage(error)
            : "This module doesn't exist."}
        </RecordPlaceholder>
      </main>
    </>
  )
}

function ModuleScreen({
  project,
  module,
  projectName,
  replaceModule,
}: {
  project: string
  module: ModuleDetail
  projectName: string
  replaceModule: (next: ModuleDetail) => Promise<unknown>
}) {
  const revalidate = useInvalidate()
  const [expanded, setExpanded] = React.useState(false)
  const update = useFrappePost<{ message: ModuleDetail }>(
    "setu.api.module.update_module"
  )

  // The form starts from the saved module. An edit sends only the fields that
  // differ from it, since the server leaves every field it is not sent alone,
  // so a save here never undoes what someone changed in Desk meanwhile.
  const saved = React.useMemo(() => moduleValues(module), [module])
  const autosave = useAutosaveForm({
    saved,
    // Saving the description stores and prunes its images, so it waits for
    // its Save button.
    manual: ["description"],
    typed: MODULE_TYPED,
    onRefused: toastRefusal(MODULE_LABELS, MODULE_TYPED),
    prepare: prepareModule,
    save: async (changes) => {
      const response = await update.call({ name: module.name, ...changes })
      const next = response.message
      // A move re-renders this page at the module's new project's URL.
      await replaceModule(next)
      // The lists show the name, summary and lead (and a move takes the row
      // from one to the other); the timeline logs the change.
      void revalidate(modulesKey(project))
      void revalidate(moduleActivityKey(module.name))
      if (next.project !== project) {
        void revalidate(modulesKey(next.project))
        // The one save that changes where the page is, so it says so.
        toast.success(`Moved to ${next.project_name ?? next.project}`)
      }
      return moduleValues(next)
    },
  })
  const { form, flush } = autosave

  const canWrite = module.can_write
  useScope("module")
  useCommand("module.toggleDescription", () => setExpanded((value) => !value), {
    enabled: canWrite,
  })
  useCommand("module.collapseDescription", () => setExpanded(false), {
    enabled: expanded,
  })
  // ⌘↵ in the comment box posts the comment; it does not save the page.
  const inComment = useScopeStack().includes("module-comment")
  useCommand("module.save", () => void autosave.saveAll(), {
    enabled: canWrite && !inComment,
  })

  const footer = <ModuleSections module={module} projectName={projectName} />
  const activity = <ModuleActivityLog module={module} />

  return (
    <>
      <ProjectHeader
        name={project}
        projectName={projectName}
        section="Modules"
        page={{
          title: module.module_name,
          id: module.name,
          sectionTo: "/projects/$name/modules",
        }}
      >
        <ModuleActions
          project={project}
          module={module}
          canDelete={module.can_delete}
        />
      </ProjectHeader>
      <main className="flex min-h-0 flex-1 flex-col">
        {canWrite ? (
          <ModuleForm
            form={form}
            module={module}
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
          <ModuleReadOnly
            module={module}
            projectName={projectName}
            footer={footer}
            activity={activity}
          />
        )}
      </main>
      <UnsavedEditsDialog
        leaving={autosave.leaving}
        record={module.module_name}
        reason={
          autosave.error ?? refusedReason(autosave.fieldErrors, MODULE_TYPED)
        }
        saving={autosave.status === "saving"}
        conflict={autosave.status === "conflict"}
        description={autosave.manualPending}
      />
    </>
  )
}
