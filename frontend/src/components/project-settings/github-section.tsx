import * as React from "react"
import { useStore } from "@tanstack/react-form"
import { useQueryClient } from "@tanstack/react-query"
import {
  GitBranchIcon,
  PowerOffIcon,
  RefreshCwIcon,
  UnlinkIcon,
} from "lucide-react"
import { toast } from "sonner"

import { ActionButton } from "@/components/app-ui/action-button"
import { CompactField } from "@/components/app-ui/field-controls"
import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import {
  GitHubTime,
  RepositoryLink,
  VisibilityBadge,
} from "@/components/github/github-parts"
import { RepositoryCombobox } from "@/components/github/repository-combobox"
import { Button } from "@/components/ui/button"
import { FieldError, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { useServerAction } from "@/hooks/use-server-action"
import { submitOnce, useAppForm } from "@/lib/form"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappePost, useInvalidate } from "@/lib/frappe-query"
import {
  isRepositoryDetails,
  TASK_GITHUB_KEYS,
  projectGitHubKey,
  repositoryCandidatesKey,
  useProjectGitHub,
  useRepositoryCandidates,
  waitingLinks,
  type ActivationImportState,
  type ProjectGitHub,
} from "@/lib/github"

import {
  EnableGitHubSyncDialog,
  MissingEvents,
} from "./enable-github-sync-dialog"

// Project Settings → GitHub (docs/adr/0007, 0008). Everyone who can read
// the Project sees its repository and how sync is doing. Only an Envision
// Administrator with write access to it (`can_manage`, which
// the server checks again on every action) connects a repository, turns
// sync on after the warnings, turns it off, retries or disconnects. Connecting
// never turns sync on, and nothing here changes a Task's repository.

type ProjectAction = "disable" | "retry" | "sharing"

const IMPORT_TEXT: Record<ActivationImportState, string> = {
  Queued: "Existing Issues: waiting to import.",
  Running: "Existing Issues: importing…",
  Done: "Existing Issues were imported.",
  Failed: "Importing existing Issues failed. Retry to continue.",
}

export function GitHubSection({
  project,
  projectName,
}: {
  /** The Project's name (its id). */
  project: string
  projectName: string
}) {
  const queryClient = useQueryClient()
  const { data, error, isLoading, refetch } = useProjectGitHub(project)
  const revalidate = useInvalidate()
  const view = data?.message

  /** The server's answer is the new state; Tasks' GitHub state follows it. */
  async function show(next: ProjectGitHub) {
    queryClient.setQueryData(projectGitHubKey(project), { message: next })
    void revalidate(TASK_GITHUB_KEYS)
    void revalidate(repositoryCandidatesKey(project))
  }

  let body: React.ReactNode
  if (isLoading && !view) {
    body = <Skeleton className="h-28 w-full rounded-xl" />
  } else if (!view) {
    body = (
      <div className="flex items-center gap-3">
        <p role="alert" className="grow text-sm text-destructive">
          {error
            ? frappeErrorMessage(error)
            : "GitHub settings could not be loaded."}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void refetch()}
        >
          Try again
        </Button>
      </div>
    )
  } else if (!view.connected) {
    body = view.can_manage ? (
      <ConnectRepository project={project} onConnected={show} />
    ) : (
      <p className="text-sm leading-5 text-muted-foreground">
        This project isn&apos;t connected to a GitHub repository. An Envision
        Administrator can connect one.
      </p>
    )
  } else {
    body = (
      <ConnectedRepository
        view={view}
        project={project}
        projectName={projectName}
        onChange={show}
      />
    )
  }

  return (
    <section
      aria-labelledby="project-github-heading"
      className="flex flex-col gap-6 border-t pt-8 md:flex-row md:gap-12"
    >
      <div className="flex shrink-0 flex-col gap-1.5 md:w-54">
        <h2
          id="project-github-heading"
          className="flex items-center gap-2 text-base font-semibold"
        >
          <GitBranchIcon aria-hidden="true" className="size-4" />
          GitHub
        </h2>
        <p className="text-compact leading-5 text-muted-foreground">
          One repository whose Issues sync with this project's tasks, both ways.
        </p>
      </div>
      <div className="flex grow flex-col gap-5">{body}</div>
    </section>
  )
}

/** A manager picks one repository no other Project uses. Sync stays off. */
function ConnectRepository({
  project,
  onConnected,
}: {
  project: string
  onConnected: (view: ProjectGitHub) => Promise<void>
}) {
  const candidates = useRepositoryCandidates(project)
  const connect = useFrappePost<{ message: ProjectGitHub }>(
    "setu.api.github.connect_project_repository"
  )
  const repositories = candidates.data?.message ?? []

  const form = useAppForm({
    defaultValues: { repository: "" },
    onSubmit: async ({ value }) => {
      // On failure the hook exposes `error`, rendered below.
      const response = await connect
        .call({ project, repository: value.repository })
        .catch(() => null)
      if (!response) {
        // Another project may have taken it meanwhile.
        void candidates.refetch()
        return
      }
      form.reset()
      await onConnected(response.message)
      toast.success(
        "Repository connected. Sync stays off until you turn it on."
      )
    },
  })
  const submitting = useStore(form.store, (state) => state.isSubmitting)
  const picked = useStore(form.store, (state) => state.values.repository)

  if (candidates.isLoading && !candidates.data) {
    return <Skeleton className="h-20 w-full rounded-xl" />
  }
  if (candidates.error && !candidates.data) {
    return (
      <div className="flex items-center gap-3">
        <p role="alert" className="grow text-sm text-destructive">
          {frappeErrorMessage(candidates.error)}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void candidates.refetch()}
        >
          Try again
        </Button>
      </div>
    )
  }
  if (!repositories.length) {
    return (
      <p className="text-sm leading-5 text-muted-foreground">
        No repository is available. An Envision Administrator connects this
        site&apos;s GitHub App and gives it access to repositories in Settings →
        GitHub. Repositories other projects use aren&apos;t listed.
      </p>
    )
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void submitOnce(form)
      }}
    >
      <form.Field
        name="repository"
        validators={{
          onSubmit: ({ value }) =>
            value ? undefined : "Choose a repository to connect.",
        }}
      >
        {(field) => {
          const fieldError = field.state.meta.errors.find(
            (item) => typeof item === "string"
          )
          return (
            <CompactField data-invalid={fieldError ? true : undefined}>
              <FieldLabel htmlFor="project-github-repository">
                Repository
              </FieldLabel>
              <RepositoryCombobox
                id="project-github-repository"
                repositories={repositories}
                value={field.state.value}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                disabled={submitting}
                invalid={Boolean(fieldError)}
              />
              <FieldError>{fieldError}</FieldError>
            </CompactField>
          )
        }}
      </form.Field>
      <p className="text-xs leading-4.5 text-muted-foreground">
        Connecting syncs nothing. You turn sync on next, after reviewing what is
        shared. A repository connects to one project only.
      </p>
      {connect.error ? (
        <FieldError>{frappeErrorMessage(connect.error)}</FieldError>
      ) : null}
      <div className="flex justify-end">
        <ActionButton type="submit" size="md" disabled={!picked || submitting}>
          {submitting ? "Connecting…" : "Connect repository"}
        </ActionButton>
      </div>
    </form>
  )
}

function ConnectedRepository({
  view,
  project,
  projectName,
  onChange,
}: {
  view: ProjectGitHub
  project: string
  projectName: string
  onChange: (view: ProjectGitHub) => Promise<void>
}) {
  const disable = useServerAction<{ message: ProjectGitHub }>(
    "setu.api.github.disable_project_sync"
  )
  const retry = useServerAction<{ message: ProjectGitHub }>(
    "setu.api.github.retry_project_sync"
  )
  const enable = useFrappePost<{ message: ProjectGitHub }>(
    "setu.api.github.enable_project_sync"
  )
  const disconnect = useFrappePost<{ message: ProjectGitHub }>(
    "setu.api.github.disconnect_project_repository"
  )
  const sharing = useServerAction<{ message: ProjectGitHub }>(
    "setu.api.github.set_pr_sharing"
  )
  const actions = { disable, retry, sharing }
  const [dialog, setDialog] = React.useState<"enable" | "disconnect" | null>(
    null
  )
  const busy = disable.loading || retry.loading || sharing.loading
  // Only the latest action's refusal shows, under the buttons.
  const actionError = disable.error ?? retry.error ?? sharing.error

  function clearErrors() {
    disable.clearError()
    retry.clearError()
    sharing.clearError()
  }

  /** One action at a time. */
  function act(action: ProjectAction, success: string) {
    if (busy) return
    clearErrors()
    void actions[action].run(
      action === "sharing"
        ? {
            project,
            repository: view.repository?.id,
            enabled: !view.share_pr_progress,
          }
        : { project },
      {
        onSuccess: async (response) => {
          await onChange(response.message)
          toast.success(success)
        },
      }
    )
  }

  const repository = view.repository
  const details =
    repository && isRepositoryDetails(repository) ? repository : null
  const fullName = details?.full_name ?? null
  const counts = view.counts
  const linkedTasks =
    waitingLinks(counts) +
    counts.synced +
    counts.cron_sync +
    counts.to_be_deleted
  const failedImport = view.activation_import_state === "Failed"
  // Anything still to sync, including keys whose job was lost.
  const canRetry =
    failedImport ||
    waitingLinks(counts) + counts.cron_sync + counts.to_be_deleted > 0
  // Blockers other than sync being off: access, site or app.
  const problem =
    view.blocker && view.blocker !== "sync_not_enabled"
      ? view.blocker_message
      : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <RepositoryLink
            fullName={fullName}
            url={details?.html_url}
            fallback={`Repository ${repository?.id ?? ""} (no longer listed by the GitHub App)`}
          />
          {details ? <VisibilityBadge isPrivate={details.private} /> : null}
        </div>
        <p className="text-sm leading-5" aria-live="polite">
          {syncText(view)}
        </p>
        {problem ? (
          <p role="alert" className="text-sm leading-5 text-destructive">
            {problem}
          </p>
        ) : null}
        {view.sync_enabled ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Turned on</dt>
            <dd>
              {view.activated_on ? (
                <GitHubTime value={view.activated_on} />
              ) : (
                "—"
              )}
              {view.activated_by ? ` by ${view.activated_by}` : ""}
            </dd>
            <dt className="text-muted-foreground">Tasks</dt>
            <dd>{countsText(view)}</dd>
          </dl>
        ) : null}
        {view.activation_import_state ? (
          <p
            className={
              failedImport
                ? "text-sm leading-5 text-destructive"
                : "text-sm leading-5 text-muted-foreground"
            }
          >
            {IMPORT_TEXT[view.activation_import_state]}
          </p>
        ) : null}
      </div>

      {view.can_manage && view.sync_enabled ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-48 flex-1">
            <h3 className="text-sm font-medium">Pull request progress</h3>
            <p
              className="text-compact leading-5 text-muted-foreground"
              id="pr-sharing-description"
            >
              Share PR numbers, links, states and check results with everyone
              who can read a linked task, even without GitHub access. Code and
              reviews stay private.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-describedby="pr-sharing-description"
            disabled={busy || (!view.share_pr_progress && Boolean(problem))}
            onClick={() =>
              act(
                "sharing",
                view.share_pr_progress
                  ? "Stopped sharing PR progress"
                  : "Sharing PR progress"
              )
            }
          >
            {sharing.loading
              ? "Saving…"
              : view.share_pr_progress
                ? "Stop sharing"
                : "Share PR progress"}
          </Button>
        </div>
      ) : null}

      {view.can_manage && view.last_error ? (
        <p role="alert" className="text-sm leading-5 text-destructive">
          Last error: {view.last_error}
        </p>
      ) : null}
      {view.can_manage && view.missing_events.length ? (
        <MissingEvents events={view.missing_events} />
      ) : null}

      {view.can_manage ? (
        <div className="flex flex-wrap items-center gap-2">
          {!view.sync_enabled ? (
            <ActionButton
              type="button"
              size="md"
              disabled={busy || Boolean(view.inactive_reason)}
              onClick={() => {
                clearErrors()
                setDialog("enable")
              }}
            >
              Turn on sync…
            </ActionButton>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => act("disable", "GitHub sync turned off")}
            >
              <PowerOffIcon />
              {disable.loading ? "Turning off…" : "Turn off sync"}
            </Button>
          )}
          {view.sync_enabled && canRetry ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => act("retry", "Retrying GitHub sync")}
            >
              <RefreshCwIcon />
              {retry.loading ? "Retrying…" : "Retry now"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={busy}
            onClick={() => {
              clearErrors()
              setDialog("disconnect")
            }}
          >
            <UnlinkIcon />
            Disconnect repository…
          </Button>
        </div>
      ) : null}
      {actionError ? (
        <p role="alert" className="text-sm leading-5 text-destructive">
          {actionError}
        </p>
      ) : null}

      {view.can_manage ? (
        <>
          <EnableGitHubSyncDialog
            open={dialog === "enable"}
            onOpenChange={(open) => {
              if (!open) setDialog(null)
            }}
            project={project}
            projectName={projectName}
            enable={enable.call}
            onEnabled={async (next) => {
              await onChange(next).catch(() => undefined)
              toast.success(`GitHub sync is on for ${projectName}`)
            }}
          />
          <ConfirmDialog
            open={dialog === "disconnect"}
            onOpenChange={(open) => {
              if (!open) setDialog(null)
            }}
            onConfirm={async () => {
              const response = await disconnect.call({ project })
              await onChange(response.message).catch(() => undefined)
              toast(`${fullName ?? "Repository"} disconnected`)
            }}
          >
            <ConfirmHeader
              tone="destructive"
              icon={<UnlinkIcon />}
              title={`Disconnect ${fullName ?? "this repository"}?`}
              description="Sync stops for this project. Nothing is deleted in Envision or on GitHub."
            />
            <p className="text-sm leading-5">
              {linkedTasks
                ? `${linkedTasks === 1 ? "1 task stays linked to its Issue" : `${linkedTasks} tasks stay linked to their Issues`}, and changes made here wait. `
                : "No tasks are linked to Issues yet. "}
              Connecting the same repository and turning sync on again merges
              both sides. Turning sync on for another repository removes these
              links and drops what is waiting; their Issues stay on GitHub.
            </p>
            <ConfirmFooter
              tone="destructive"
              label="Disconnect"
              pendingLabel="Disconnecting…"
              ready
            />
          </ConfirmDialog>
        </>
      ) : null}
    </div>
  )
}

function syncText(view: ProjectGitHub): string {
  if (!view.sync_enabled) {
    return view.can_manage
      ? "Sync is off. Nothing moves between Envision and GitHub until you turn it on. Changes to linked tasks wait for that."
      : "Sync is off. Nothing moves between Envision and GitHub."
  }
  return "Sync is on: every Issue imports as a task, and tasks tagged github publish as Issues. Linked ones stay in sync both ways, and deleting one deletes the other."
}

function countsText(view: ProjectGitHub): string {
  const {
    not_synced: notSynced,
    synced,
    to_be_updated: toBeUpdated,
    cron_sync: cronSync,
    to_be_deleted: toBeDeleted,
    unlinked,
  } = view.counts
  const parts = [`${synced} synced`]
  if (notSynced) parts.push(`${notSynced} not on GitHub yet`)
  if (toBeUpdated) parts.push(`${toBeUpdated} with updates waiting`)
  if (cronSync) parts.push(`${cronSync} retrying`)
  if (toBeDeleted) parts.push(`${toBeDeleted} being deleted`)
  if (unlinked) parts.push(`${unlinked} unlinked`)
  return parts.join(" · ")
}
