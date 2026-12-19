import * as React from "react"
import { Combobox } from "@base-ui/react/combobox"
import {
  ExternalLinkIcon,
  GitBranchIcon,
  RefreshCwIcon,
  SearchIcon,
} from "lucide-react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { useServerAction } from "@/hooks/use-server-action"
import { submitOnce, useAppForm } from "@/lib/form"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  submitGitHubManifest,
  useGitHubAccount,
  useGitHubConnection,
  type GitHubManifestSubmission,
  type ManagedGitHubConnection,
} from "@/lib/github"

export type GitHubResult =
  | "connected"
  | "pending"
  | "registration_failed"
  | "installation_failed"

const CALLBACK_MESSAGES: Record<GitHubResult, string> = {
  connected:
    "GitHub installation connected. Repository access is listed below.",
  pending:
    "GitHub installation is pending confirmation or approval. After GitHub completes it, use Refresh below to check repository access.",
  registration_failed:
    "GitHub App registration could not be completed. Check whether the app was created on GitHub before trying again. If it is already listed below, use Install on GitHub.",
  installation_failed:
    "The installation could not be refreshed. Try Refresh below, or start Install on GitHub again from this page.",
}

export function GitHubSettings({ result }: { result?: GitHubResult }) {
  const { data, error, isLoading, refetch } = useGitHubConnection()

  return (
    <section className="grid gap-4" aria-labelledby="github-heading">
      <div className="grid gap-1">
        <h2
          id="github-heading"
          className="flex items-center gap-2 text-lg font-semibold tracking-tight"
        >
          <GitBranchIcon className="size-5" />
          GitHub
        </h2>
        <p className="text-sm text-muted-foreground">
          Connect this site's own GitHub App and choose which repositories it
          may access. Each project then connects one repository and turns on
          Issue sync in its own settings.
        </p>
      </div>
      {result ? (
        <p
          role={
            result === "connected" || result === "pending" ? "status" : "alert"
          }
          className="rounded-xl border p-3 text-sm"
        >
          {CALLBACK_MESSAGES[result]}
        </p>
      ) : null}
      {isLoading ? (
        <p className="text-sm text-muted-foreground">
          Loading GitHub connection…
        </p>
      ) : error ? (
        <div className="grid gap-2">
          <p role="alert" className="text-sm text-destructive">
            {frappeErrorMessage(error)}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : data?.message.can_manage ? (
        <ManageGitHub
          connection={data.message}
          onRefresh={() => refetch({ throwOnError: true })}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          An Envision Administrator can connect GitHub for this site.
        </p>
      )}
    </section>
  )
}

// A plain filterable list, not a picker: rows are links out to GitHub, so a
// search field over the list fits better than Combobox/Command option roles.
// Base UI's filter matches "owner/name" like the project RepositoryCombobox.
function RepositoryAccessList({
  repositories,
}: {
  repositories: ManagedGitHubConnection["repositories"]
}) {
  const [query, setQuery] = React.useState("")
  const filter = Combobox.useFilter()
  const trimmed = query.trim()
  const matches = trimmed
    ? repositories.filter((repository) =>
        filter.contains(repository.full_name, trimmed)
      )
    : repositories

  return (
    <div className="grid gap-2">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          placeholder="Search repositories"
          aria-label="Search accessible repositories"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {trimmed ? (
          <InputGroupAddon align="inline-end">
            <InputGroupText aria-live="polite">
              {matches.length} of {repositories.length}
            </InputGroupText>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      {matches.length ? (
        <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
          {matches.map((repository) => (
            <li
              key={repository.name}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <a
                href={repository.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all underline-offset-4 hover:underline"
              >
                {repository.full_name}
              </a>
              <span className="text-xs text-muted-foreground">
                {repository.private ? "Private" : "Public"}
                {repository.archived ? " · Archived" : ""}
                {!repository.has_issues ? " · Issues disabled" : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border px-3 py-6 text-center text-sm text-muted-foreground">
          No repository matches “{trimmed}”.
        </p>
      )}
    </div>
  )
}

function ManageGitHub({
  connection,
  onRefresh,
}: {
  connection: ManagedGitHubConnection
  onRefresh: () => Promise<unknown>
}) {
  const { refetch: refreshAccount } = useGitHubAccount()
  const settingsPath =
    connection.owner_type === "Organization" && connection.owner_login
      ? `/organizations/${encodeURIComponent(connection.owner_login)}/settings/apps`
      : "/settings/apps"
  const appSettings = `https://github.com${settingsPath}/${encodeURIComponent(connection.app_slug ?? "")}`
  const create = useServerAction<{ message: GitHubManifestSubmission }>(
    "setu.api.github.start_app_creation"
  )
  const install = useServerAction<{ message: { url: string } }>(
    "setu.api.github.get_install_url"
  )
  const refresh = useServerAction("setu.api.github.refresh_connection")
  const rebind = useServerAction("setu.api.github.confirm_site_url")
  const disconnect = useServerAction("setu.api.github.disconnect")
  const [confirmingDisconnect, setConfirmingDisconnect] = React.useState(false)
  const [confirmingRebind, setConfirmingRebind] = React.useState(false)
  const [leaving, setLeaving] = React.useState(false)

  React.useEffect(() => {
    // Back from GitHub may restore this document from the browser's cache.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false)
    }
    window.addEventListener("pageshow", onPageShow)
    return () => window.removeEventListener("pageshow", onPageShow)
  }, [])

  /**
   * After an action succeeds, load the connection again. A failed reload
   * shows as that action's error: the action itself went through.
   */
  async function reload() {
    await Promise.all([onRefresh(), refreshAccount()]).catch(() => {
      throw new Error(
        "The action completed, but connection status could not be refreshed. Reload this page."
      )
    })
  }

  const form = useAppForm({
    defaultValues: { owner_type: "Organization", organization: "" },
    onSubmit: async ({ value }) => {
      if (leaving) return
      // A refusal, or GitHub failing to open, shows as `create.error`.
      await create.run(
        {
          owner_type: value.owner_type,
          organization: value.organization.trim(),
        },
        {
          onSuccess: (response) => {
            setLeaving(true)
            try {
              submitGitHubManifest(response.message)
            } catch (error) {
              setLeaving(false)
              throw error instanceof Error
                ? error
                : new Error("Could not open GitHub.")
            }
          },
        }
      )
    },
  })

  const busy =
    leaving ||
    create.loading ||
    install.loading ||
    refresh.loading ||
    rebind.loading ||
    disconnect.loading
  const activeInstallations = connection.installations.filter(
    (installation) => !installation.removed
  )
  const repositories = connection.repositories.filter(
    (repository) => repository.available
  )
  const ready = !connection.configuration_error && !connection.url_changed
  const actionError =
    create.error ||
    install.error ||
    refresh.error ||
    rebind.error ||
    disconnect.error

  return (
    <div className="grid gap-4 rounded-2xl border p-4">
      {connection.configuration_error ? (
        <p role="alert" className="text-sm text-destructive">
          {connection.configuration_error}
        </p>
      ) : null}
      {connection.public_url ? (
        <p className="text-xs break-all text-muted-foreground">
          Public site: {connection.public_url}
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      ) : null}

      {!connection.configured ? (
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (!leaving) void submitOnce(form)
          }}
        >
          <form.Field name="owner_type">
            {(field) => (
              <div className="grid gap-2">
                <label
                  htmlFor="github-owner-type"
                  className="text-sm font-medium"
                >
                  GitHub App owner
                </label>
                <select
                  id="github-owner-type"
                  className="h-9 rounded-xl border bg-background px-3 text-sm"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    field.handleChange(event.target.value)
                    form.resetField("organization")
                  }}
                  disabled={busy}
                >
                  <option value="Organization">
                    Organization (recommended)
                  </option>
                  <option value="User">Personal account</option>
                </select>
              </div>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.owner_type}>
            {(ownerType) =>
              ownerType === "Organization" ? (
                <form.Field
                  name="organization"
                  validators={{
                    onChange: ({ value }) =>
                      /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(
                        value.trim()
                      )
                        ? undefined
                        : "Enter the GitHub organization login.",
                  }}
                >
                  {(field) => (
                    <div className="grid gap-2">
                      <label
                        htmlFor="github-organization"
                        className="text-sm font-medium"
                      >
                        Organization login
                      </label>
                      <Input
                        id="github-organization"
                        placeholder="your-organization"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        aria-invalid={field.state.meta.errors.length > 0}
                        aria-describedby="github-organization-error"
                        disabled={busy}
                      />
                      <span
                        id="github-organization-error"
                        className="text-xs text-destructive"
                      >
                        {field.state.meta.errors.join(" ")}
                      </span>
                    </div>
                  )}
                </form.Field>
              ) : null
            }
          </form.Subscribe>
          <p className="text-xs text-muted-foreground">
            You need permission to create a GitHub App for this owner. The
            private app can only be installed on that account. GitHub will ask
            which repositories it may access; credentials stay on this Envision
            site.
          </p>
          <form.Subscribe
            selector={(state) => [state.canSubmit, state.isSubmitting]}
          >
            {([canSubmit, isSubmitting]) => (
              <Button
                type="submit"
                disabled={!ready || busy || !canSubmit || isSubmitting}
              >
                <GitBranchIcon />
                {isSubmitting || leaving
                  ? "Opening GitHub…"
                  : "Create GitHub App"}
              </Button>
            )}
          </form.Subscribe>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid gap-1">
              <a
                href={`https://github.com/apps/${connection.app_slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
              >
                {connection.app_slug}
                <ExternalLinkIcon className="size-3" />
              </a>
              <p className="text-xs text-muted-foreground">
                Owner: {connection.owner_login} ·{" "}
                {activeInstallations.length
                  ? "Installed"
                  : "App created, not installed"}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !ready}
              onClick={() =>
                void install.run(
                  {},
                  {
                    onSuccess: (response) =>
                      window.location.assign(response.message.url),
                  }
                )
              }
            >
              {activeInstallations.length
                ? "Manage repository access"
                : "Install on GitHub"}
              <ExternalLinkIcon />
            </Button>
          </div>

          {connection.url_changed && connection.public_url ? (
            <div className="grid gap-3 rounded-xl bg-muted p-3 text-sm">
              <p className="font-medium">The site's public address changed.</p>
              <p>
                In this GitHub App's settings, update the Setup URL and the
                callback URL for personal reviews. Then confirm. Envision will
                update the webhook URL automatically. Do this only on the
                original site, not a restored clone that would compete with it.
              </p>
              <a
                href="https://github.com/settings/apps"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                Open GitHub App settings (organization-owned apps are under the
                organization's settings)
              </a>
              <p className="text-xs break-all">
                Setup URL: {connection.callback_urls.setup}
              </p>
              {connection.callback_urls.user ? (
                <p className="text-xs break-all">
                  Callback URL: {connection.callback_urls.user}
                </p>
              ) : null}
              {connection.binding_changed ? (
                <p>
                  This site also looks like a copy of the site that connected
                  GitHub. Confirming makes it the only site that syncs Issues.
                </p>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void rebind.run(
                    { setup_url_updated: true },
                    { onSuccess: reload }
                  )
                }
              >
                I updated the Setup URL — confirm new address
              </Button>
            </div>
          ) : null}

          {connection.binding_changed && !connection.url_changed ? (
            <div className="grid gap-3 rounded-xl bg-muted p-3 text-sm">
              <p className="font-medium">
                This site looks like a copy of the site that connected GitHub.
              </p>
              <p>
                Issue sync is stopped here, so two sites never write the same
                Issues. Confirm only if this site should own the integration
                from now on, after disconnecting or retiring the original.
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  rebind.clearError()
                  setConfirmingRebind(true)
                }}
              >
                This site owns GitHub sync now…
              </Button>
            </div>
          ) : null}

          {connection.callback_urls.user && !connection.url_changed ? (
            <details
              className="min-w-0 text-sm"
              open={
                connection.user_auth_configured === false ||
                !!connection.review_grants_missing?.length ||
                !!connection.progress_events_missing?.length
              }
            >
              <summary className="cursor-pointer font-medium">
                Set up personal pull request reviews
              </summary>
              <div className="mt-2 grid gap-2 text-compact text-muted-foreground">
                <p>
                  New apps register this callback automatically. For an existing
                  app, open{" "}
                  <a
                    href={appSettings}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-4"
                  >
                    GitHub App settings
                  </a>{" "}
                  under the owner’s account or organization. Under General, add
                  this Callback URL and save. Keep the Setup URL separate.
                </p>
                <code className="break-all text-foreground select-all">
                  {connection.callback_urls.user}
                </code>
                {connection.user_auth_configured === false ? (
                  <p role="alert" className="text-destructive">
                    This site needs the app’s client ID and secret for personal
                    reviews. Restore the missing credentials on the site. Issue
                    sync can continue without them.
                  </p>
                ) : null}
                {connection.progress_events_missing?.length ? (
                  <p>
                    For live PR and check updates, subscribe to these events
                    under Permissions &amp; events and refresh:{" "}
                    {connection.progress_events_missing.join(", ")}.
                  </p>
                ) : null}
                {connection.review_grants_missing?.length ? (
                  <p role="alert" className="text-destructive">
                    Missing repository permissions:{" "}
                    {connection.review_grants_missing.join(", ")}. Update
                    Permissions & events, have the installation owner approve
                    the changes, then Refresh.
                  </p>
                ) : (
                  <p>
                    Check Permissions & events for Contents (read) and Pull
                    requests (read and write). After the installation owner
                    approves changes, use Refresh below to check access.
                  </p>
                )}
              </div>
            </details>
          ) : null}

          {connection.missing_events.length ? (
            <p role="alert" className="text-sm text-destructive">
              The app doesn't receive these webhook events:{" "}
              {connection.missing_events.join(", ")}. In the app's settings on
              GitHub, open Permissions & events, subscribe to them, then
              Refresh.
            </p>
          ) : null}

          {activeInstallations.some(
            (installation) => installation.suspended
          ) ? (
            <p role="alert" className="text-sm text-destructive">
              GitHub suspended this installation. Restore access on GitHub, then
              refresh.
            </p>
          ) : null}
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">
                Accessible repositories ({repositories.length})
              </h3>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || !ready}
                onClick={() => void refresh.run({}, { onSuccess: reload })}
              >
                <RefreshCwIcon />
                {refresh.loading ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
            {repositories.length ? (
              <RepositoryAccessList repositories={repositories} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Install the app and select a test repository on GitHub, then
                refresh.
              </p>
            )}
          </div>
          <div className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
            {connection.last_delivery ? (
              <>
                <p>
                  Last verified webhook: {connection.last_delivery.event}
                  {connection.last_delivery.action
                    ? ` / ${connection.last_delivery.action}`
                    : ""}
                  {" · "}
                  {connection.last_delivery.status}
                  {" · "}
                  {connection.last_delivery.creation}
                </p>
                {connection.last_delivery.error ? (
                  <p>{connection.last_delivery.error}</p>
                ) : null}
              </>
            ) : (
              <p>
                No verified webhook received yet. Use GitHub's webhook settings
                to send a ping.
              </p>
            )}
          </div>
          <Button
            variant="destructive"
            size="sm"
            disabled={busy || !ready}
            onClick={() => {
              disconnect.clearError()
              setConfirmingDisconnect(true)
            }}
          >
            Disconnect site’s GitHub App
          </Button>
        </>
      )}

      <AlertDialog
        open={confirmingDisconnect}
        onOpenChange={(open) => {
          if (!busy) setConfirmingDisconnect(open)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Disconnect the site’s GitHub App?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This uninstalls the app from its connected account and removes
              this site's credentials, including everyone’s personal review
              tokens. It does not delete repositories or Issues. The app
              registration remains on GitHub; delete it there if no longer
              needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {connection.project_routes > 0 ? (
            <p className="text-sm">
              It also removes{" "}
              {connection.project_routes === 1
                ? "1 project's repository connection"
                : `${connection.project_routes} projects' repository connections`}
              .{" "}
              {connection.sync_links > 0
                ? `${connection.sync_links === 1 ? "1 synced task stays linked to its Issue" : `${connection.sync_links} synced tasks stay linked to their Issues`}. Reconnecting the same repositories and turning sync on again merges both sides.`
                : "No tasks sync through them."}
            </p>
          ) : null}
          {disconnect.error ? (
            <p role="alert" className="text-sm text-destructive">
              {disconnect.error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                void disconnect.run(
                  {},
                  {
                    onSuccess: async () => {
                      setConfirmingDisconnect(false)
                      await reload()
                    },
                  }
                )
              }
            >
              {disconnect.loading ? "Disconnecting…" : "Disconnect"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmingRebind}
        onOpenChange={(open) => {
          if (!busy) setConfirmingRebind(open)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Make this site the one that syncs?
            </AlertDialogTitle>
            <AlertDialogDescription>
              From now on this site writes to GitHub with this app. If the
              original site still runs with the same app, both would change the
              same Issues: disconnect or retire it first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {rebind.error ? (
            <p role="alert" className="text-sm text-destructive">
              {rebind.error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button
              disabled={busy}
              onClick={() =>
                // The same confirmation as a changed address: it rebinds the
                // site and re-registers the webhook URL.
                void rebind.run(
                  { setup_url_updated: true },
                  {
                    onSuccess: async () => {
                      setConfirmingRebind(false)
                      await reload()
                    },
                  }
                )
              }
            >
              {rebind.loading ? "Confirming…" : "This site owns it"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
