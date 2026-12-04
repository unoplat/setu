import * as React from "react"
import { useSelector } from "@tanstack/react-form"
import { useMatchRoute, useNavigate } from "@tanstack/react-router"
import type { FrappeError } from "frappe-react-sdk"
import { SquareCheckIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
  ConfirmImpact,
} from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  submitOnce,
  useAppForm,
  viewNameError,
  viewNameFormOptions,
  viewNameSchema,
} from "@/components/views/form"
import {
  closeDeleteView,
  closeRenameView,
  useDeletingView,
  useRenamingView,
  type ViewTarget,
} from "@/components/views/store"
import { plural } from "@/lib/confirm-count"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappePost, useInvalidate } from "@/lib/frappe-query"
import { filterTasks } from "@/lib/task-filters"
import { useMyTasks, useProjectTasks, type TaskSummary } from "@/lib/tasks"
import { useViews, viewsKey } from "@/lib/views"

// Paper: CV 06 — View actions menu, CV 07 — Confirm delete view. The rename
// and delete dialogs for Custom Views, one pair for the whole app (store.ts).
export function ViewDialogs() {
  const renaming = useRenamingView()
  const deleting = useDeletingView()
  // Each keeps its last target while it closes, so the text does not vanish
  // mid-animation.
  const renameTarget = useLast(renaming)
  const deleteTarget = useLast(deleting)
  return (
    <>
      <Dialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) closeRenameView()
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          {renameTarget ? (
            <RenameViewForm
              key={renameTarget.view.name}
              target={renameTarget}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      {deleteTarget ? (
        <DeleteViewDialog target={deleteTarget} open={deleting !== null} />
      ) : null}
    </>
  )
}

function useLast<T>(value: T | null): T | null {
  const [last, setLast] = React.useState(value)
  if (value !== null && value !== last) setLast(value)
  return value ?? last
}

function RenameViewForm({ target }: { target: ViewTarget }) {
  const id = React.useId()
  const revalidate = useInvalidate()
  const { call } = useFrappePost<{ message: unknown }>(
    "setu.api.view.update_view"
  )
  // Keyed by the view (ViewDialogs), so the name starts from the saved one
  // each time the dialog opens; no prop syncing.
  const form = useAppForm({
    ...viewNameFormOptions,
    defaultValues: { view_name: target.view.view_name },
    onSubmit: async ({ value, formApi }) => {
      const { view_name } = viewNameSchema.parse(value)
      if (view_name === target.view.view_name) {
        closeRenameView()
        return
      }
      try {
        await call({ name: target.view.name, view_name })
        await revalidate(viewsKey(target.project))
        closeRenameView()
      } catch (caught) {
        // Cleared by the next edit of the name.
        formApi.setErrorMap({
          onSubmit: {
            form: frappeErrorMessage(caught as FrappeError),
            fields: {},
          },
        })
      }
    },
  })
  const submitting = useSelector(form.store, (state) => state.isSubmitting)
  const empty = useSelector(
    form.store,
    (state) => !state.values.view_name.trim()
  )
  const error = useSelector(form.store, viewNameError)

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void submitOnce(form)
      }}
      className="contents"
    >
      <DialogHeader>
        <DialogTitle>Rename view</DialogTitle>
        <DialogDescription>
          Only the name changes. The view keeps its filters.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>Name</Label>
        <form.Field name="view_name">
          {(field) => (
            <Input
              id={id}
              name={field.name}
              autoFocus
              autoComplete="off"
              maxLength={140}
              value={field.state.value}
              onFocus={(event) => event.target.select()}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
          )}
        </form.Field>
        {error ? (
          <p
            id={`${id}-error`}
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={closeRenameView}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting || empty}>
          {submitting ? "Renaming…" : "Rename"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function DeleteViewDialog({
  target,
  open,
}: {
  target: ViewTarget
  open: boolean
}) {
  const { project, view } = target
  const navigate = useNavigate()
  const matchRoute = useMatchRoute()
  const revalidate = useInvalidate()
  const remove = useFrappePost<{ message: { name: string } }>(
    "setu.api.view.delete_view"
  )

  async function confirm() {
    await remove.call({ name: view.name })
    // Off the view first, if it is the one open: its page has nothing left
    // to show once the list no longer holds it.
    if (project === null) {
      const viewing = matchRoute({
        to: "/my-tasks/views/$view",
        params: { view: view.name },
      })
      if (viewing) await navigate({ to: "/my-tasks", replace: true })
    } else {
      const viewing = matchRoute({
        to: "/projects/$name/views/$view",
        params: { name: project, view: view.name },
      })
      if (viewing) {
        await navigate({
          to: "/projects/$name",
          params: { name: project },
          replace: true,
        })
      }
    }
    await revalidate(viewsKey(project))
    toast.success(`“${view.view_name}” deleted`, {
      description: "Your tasks and the board are as they were.",
    })
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeDeleteView()
      }}
      onConfirm={confirm}
    >
      <DeleteViewBody target={target} />
    </ConfirmDialog>
  )
}

/** Mounted only while the confirm is open, so the count is of the Board now. */
function DeleteViewBody({ target }: { target: ViewTarget }) {
  return target.project === null ? (
    <MyTasksViewBody target={target} />
  ) : (
    <ProjectViewBody target={target} project={target.project} />
  )
}

function ProjectViewBody({
  target,
  project,
}: {
  target: ViewTarget
  project: string
}) {
  return (
    <DeleteViewContent
      target={target}
      tasks={useProjectTasks(project)}
      all="All tasks"
    />
  )
}

function MyTasksViewBody({ target }: { target: ViewTarget }) {
  return (
    <DeleteViewContent
      target={target}
      tasks={useMyTasks()}
      all="All my tasks"
    />
  )
}

function DeleteViewContent({
  target,
  tasks: { data: tasks, error, refetch },
  all,
}: {
  target: ViewTarget
  /** The Board's Tasks, as useProjectTasks or useMyTasks has them. */
  tasks: {
    data?: TaskSummary[]
    error?: FrappeError | null
    refetch: () => Promise<unknown>
  }
  /** What the Board is called without a view. */
  all: string
}) {
  const { project, view } = target
  const { views } = useViews(project)
  const filters = views?.find((v) => v.name === view.name)?.filters
  const shown =
    tasks && filters ? filterTasks(tasks, filters).length : undefined
  return (
    <>
      <ConfirmHeader
        tone="destructive"
        icon={<Trash2Icon />}
        title={`Delete “${view.view_name}”?`}
        description="Only the saved view is removed. Nothing else changes."
      />
      <ConfirmImpact
        icon={<SquareCheckIcon />}
        text={
          shown === undefined
            ? undefined
            : shown === 0
              ? "It shows no tasks right now"
              : `The ${plural(shown, "task")} it shows stay on ${all}, untouched`
        }
        error={error ?? undefined}
        onRetry={() => void refetch()}
      />
      <ConfirmFooter
        tone="destructive"
        label="Delete view"
        pendingLabel="Deleting…"
        // The count is a reassurance, not a condition: a view whose filters
        // cannot be counted can still be deleted.
        ready
      />
    </>
  )
}
