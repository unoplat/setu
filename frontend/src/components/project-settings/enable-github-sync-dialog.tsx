import * as React from "react"
import { useStore } from "@tanstack/react-form"
import type { FrappeError } from "frappe-react-sdk"
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  GitBranchIcon,
  Trash2Icon,
} from "lucide-react"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  PromptDialogContent,
  PromptDialogFooter,
  PromptDialogHeader,
  PromptDialogIcon,
} from "@/components/app-ui/prompt-dialog"
import {
  RepositoryLink,
  VisibilityBadge,
} from "@/components/github/github-parts"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useScope } from "@/lib/commands"
import { submitOnce, useAppForm } from "@/lib/form"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  audienceText,
  useSyncPreview,
  type ProjectGitHub,
  type SyncPreview,
} from "@/lib/github"

/**
 * Turning on GitHub sync for a Project (docs/adr/0008): never automatic.
 * The manager reads the repository, who can read it, the privacy, publication
 * and deletion disclaimers and the open Tasks already tagged `github`; turning
 * sync on accepts the disclaimers and publishes them. Enable sends the
 * preview's token, so a backlog that changed since is refused rather than
 * published unseen; the dialog then shows the current one and asks again.
 */
export function EnableGitHubSyncDialog({
  open,
  onOpenChange,
  project,
  projectName,
  onEnabled,
  enable,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: string
  projectName: string
  /** Show the Project's new state; never rejects. */
  onEnabled: (view: ProjectGitHub) => Promise<void>
  /** setu.api.github.enable_project_sync; rejects with the refusal. */
  enable: (params: {
    project: string
    acknowledge_private_data: boolean
    acknowledge_publication: boolean
    acknowledge_deletion: boolean
    backlog_token: string
  }) => Promise<{ message: ProjectGitHub }>
}) {
  const preview = useSyncPreview(open ? project : null)
  const current = preview.data?.message
  const [error, setError] = React.useState<string | null>(null)
  // The form is made while the dialog is closed; read what is current now.
  const refreshPreview = preview.refetch
  const latest = React.useRef({
    onEnabled,
    onOpenChange,
    enable,
    current,
    refreshPreview,
  })
  React.useEffect(() => {
    latest.current = {
      onEnabled,
      onOpenChange,
      enable,
      current,
      refreshPreview,
    }
  })

  const form = useAppForm({
    defaultValues: {},
    onSubmit: async () => {
      const reviewed = latest.current.current
      if (!reviewed) return
      setError(null)
      let response: { message: ProjectGitHub }
      try {
        // Turning sync on is accepting the disclaimers the dialog shows.
        response = await latest.current.enable({
          project,
          acknowledge_private_data: true,
          acknowledge_publication: true,
          acknowledge_deletion: true,
          backlog_token: reviewed.backlog_token,
        })
      } catch (failure) {
        setError(frappeErrorMessage(failure as FrappeError))
        // The tagged tasks may have changed since the preview: show them.
        void latest.current.refreshPreview()
        return
      }
      await latest.current.onEnabled(response.message)
      latest.current.onOpenChange(false)
    },
  })
  const submitting = useStore(form.store, (state) => state.isSubmitting)
  useScope("confirm", open)

  const repository = current?.repository
  const repositoryName = repository?.full_name ?? "this repository"
  const publicRepository = repository?.private !== true

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (!next && submitting) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
      onOpenChangeComplete={(next) => {
        if (!next) {
          setError(null)
          form.reset()
        }
      }}
    >
      <PromptDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-130">
        <PromptDialogHeader
          icon={
            <PromptDialogIcon tone="neutral">
              <GitBranchIcon />
            </PromptDialogIcon>
          }
          title={`Turn on GitHub sync for ${projectName}?`}
          description="Review what syncs in each direction."
        />

        {preview.error && !current ? (
          <div className="flex items-center gap-3">
            <p role="alert" className="grow text-sm text-destructive">
              {frappeErrorMessage(preview.error)}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void preview.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : !current ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-40 w-full" />
            <span className="sr-only">Loading what turning on sync does…</span>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              event.stopPropagation()
              void submitOnce(form)
            }}
            id="enable-github-sync"
          >
            <div className="flex flex-col gap-1.5 rounded-xl border bg-background px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <RepositoryLink
                  fullName={current.repository.full_name}
                  url={current.repository.html_url}
                  fallback={`Repository ${current.repository.id}`}
                />
                <VisibilityBadge isPrivate={current.repository.private} />
              </div>
              <p className="text-xs leading-4.5 text-muted-foreground">
                {audienceText(current.repository.private)}
              </p>
            </div>

            {current.missing_events.length ? (
              <MissingEvents events={current.missing_events} />
            ) : null}

            <ul className="divide-y rounded-xl border bg-muted/30">
              <SyncRule
                icon={
                  <ArrowDownLeftIcon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                }
                title="GitHub → Envision"
              >
                Open and new Issues (with comments) import as tasks visible to
                everyone with access to this project, even if the repository is
                private.
              </SyncRule>

              <SyncRule
                icon={
                  <ArrowUpRightIcon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                }
                title="Envision → GitHub"
                note="Private images on synced tasks become public so GitHub can display them. @mentions notify people on GitHub."
              >
                Tasks stay private in Envision by default. Add the{" "}
                <TagPill>github</TagPill> tag to sync a task, its subtasks, and
                new comments to {repositoryName}
                {publicRepository
                  ? ", where anyone may be able to read them"
                  : ""}
                .
              </SyncRule>

              <SyncRule
                icon={
                  <Trash2Icon
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-destructive"
                  />
                }
                title="Deleting"
              >
                Deleting a linked task or Issue permanently deletes the other
                and its subtasks. Neither can be restored.
              </SyncRule>
            </ul>

            <Backlog preview={current} />
          </form>
        )}

        {error ? (
          <p role="alert" className="-mt-2 text-sm leading-5 text-destructive">
            {error}
          </p>
        ) : null}

        <PromptDialogFooter>
          <DialogClose
            disabled={submitting}
            render={<Button type="button" variant="outline" size="lg" />}
          >
            Cancel
          </DialogClose>
          <ActionButton
            type="submit"
            form="enable-github-sync"
            tone="inverse"
            size="lg"
            disabled={!current || submitting}
            focusableWhenDisabled
            className="data-disabled:opacity-60"
          >
            {submitting ? "Turning on…" : "Turn on sync"}
          </ActionButton>
        </PromptDialogFooter>
      </PromptDialogContent>
    </Dialog>
  )
}

function SyncRule({
  icon,
  title,
  note,
  children,
}: {
  icon: React.ReactNode
  title: string
  note?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <li className="flex gap-3 px-4 py-3.5">
      {icon}
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm leading-5 font-medium">{title}</p>
        <p className="text-sm leading-5 text-muted-foreground">{children}</p>
        {note ? (
          <p className="text-xs leading-4.5 text-muted-foreground/80">{note}</p>
        ) : null}
      </div>
    </li>
  )
}

function TagPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-sm border bg-background px-1.5 py-0.5 align-baseline font-mono text-xs leading-none font-medium text-foreground">
      {children}
    </span>
  )
}

/** The open Tasks already tagged github, which publish when sync turns on. */
function Backlog({ preview }: { preview: SyncPreview }) {
  if (preview.backlog_count === 0) {
    return (
      <p className="text-xs leading-4.5 text-muted-foreground">
        No tasks in this project are tagged <TagPill>github</TagPill> yet.
      </p>
    )
  }
  return (
    <section
      className="flex flex-col gap-2"
      aria-labelledby="github-sync-backlog"
    >
      <h3
        id="github-sync-backlog"
        className="flex items-center gap-1.5 text-sm font-medium"
      >
        <span>Already tagged</span>
        <TagPill>github</TagPill>
        <span className="font-normal text-muted-foreground">
          ({preview.backlog_count}, subtasks included)
        </span>
      </h3>
      <ul className="max-h-40 divide-y overflow-y-auto rounded-xl border">
        {preview.backlog.map((task) => (
          <li
            key={task.name}
            className="flex items-baseline justify-between gap-3 px-4 py-2 text-sm"
          >
            <span className="min-w-0 wrap-anywhere">{task.subject}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {task.name}
              {task.subtasks
                ? ` · ${task.subtasks} subtask${task.subtasks === 1 ? "" : "s"}`
                : ""}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs leading-4.5 text-muted-foreground">
        These publish with their subtasks when sync turns on.
      </p>
    </section>
  )
}

/** Webhook events the GitHub App must receive for sync to work. */
export function MissingEvents({ events }: { events: string[] }) {
  return (
    <p
      role="alert"
      className="rounded-[12px] border border-destructive/35 bg-destructive/6 px-4 py-3 text-sm leading-5"
    >
      The GitHub App doesn&apos;t receive these events: {events.join(", ")}.
      Sync can&apos;t be turned on until it receives them. An Envision
      Administrator subscribes the app to them on GitHub (Permissions & events),
      then uses Refresh in Settings → GitHub.
    </p>
  )
}
