import * as React from "react"
import { Link } from "@tanstack/react-router"
import { ExternalLinkIcon, GitPullRequestIcon } from "lucide-react"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  PageEmptyActions,
  PageEmptyDescription,
  PageEmptyHeader,
  PageEmptyIcon,
  PageEmptyTitle,
} from "@/components/app-ui/page-empty"
import { useGitHubConnect } from "@/components/github/use-github-connect"
import { Button } from "@/components/ui/button"
import { Empty } from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  isRepositoryDetails,
  useGitHubAccount,
  useProjectGitHub,
} from "@/lib/github"

/**
 * What a pull request page needs first: a repository it can read, and the
 * viewer's own GitHub account. Until both are there it says what is missing
 * (Paper: PR · 13). Another account starts the page afresh.
 */
export function PullsGate({
  project,
  children,
}: {
  project: string
  children: React.ReactNode
}) {
  const github = useProjectGitHub(project)
  const account = useGitHubAccount()
  const view = github.data?.message
  const viewer = account.data?.message

  if (!view || !viewer) {
    const failed = view ? account : github
    return failed.error ? (
      <PullsMessage
        title="Couldn’t check the GitHub connection"
        description={frappeErrorMessage(failed.error)}
      >
        <Button variant="outline" onClick={() => void failed.refetch()}>
          Try again
        </Button>
      </PullsMessage>
    ) : (
      <PullsLoading />
    )
  }
  if (!view.connected || blocksPulls(view.inactive_reason))
    return (
      <PullsMessage
        title={
          view.connected
            ? "Pull requests can’t be read right now"
            : "No GitHub repository"
        }
        description={
          view.inactive_message ??
          "This project isn’t connected to a GitHub repository."
        }
      >
        {view.can_manage ? (
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <Link to="/projects/$name/settings" params={{ name: project }} />
            }
          >
            Open project settings
          </Button>
        ) : null}
      </PullsMessage>
    )
  if (!viewer.available)
    return (
      <PullsMessage
        title="Pull requests aren’t available here"
        description="Personal GitHub accounts can’t be connected on this site. Ask an Envision Administrator to check the GitHub connection."
      />
    )
  if (!viewer.connected)
    return (
      <ConnectPrompt
        repository={
          view.repository && isRepositoryDetails(view.repository)
            ? view.repository.full_name
            : "this project’s repository"
        }
        login={viewer.login}
      />
    )
  return <React.Fragment key={viewer.login}>{children}</React.Fragment>
}

/** Pull requests can be read with the repository's Issues turned off. */
function blocksPulls(reason: string | null) {
  return reason !== null && reason !== "issues_disabled"
}

function ConnectPrompt({
  repository,
  login,
}: {
  repository: string
  /** Connected before, and no longer. */
  login: string | null
}) {
  const { start, pending, error } = useGitHubConnect()
  return (
    <PullsMessage
      title={
        login
          ? `Reconnect @${login} to see pull requests`
          : "Connect GitHub to see pull requests"
      }
      description={`Envision shows the pull requests your own GitHub account can open in ${repository}. Reviews you send are posted as you.`}
    >
      <ActionButton size="md" disabled={pending} onClick={() => void start()}>
        {pending
          ? "Opening GitHub…"
          : login
            ? "Reconnect GitHub account"
            : "Connect GitHub account"}
        <ExternalLinkIcon aria-hidden="true" />
      </ActionButton>
      {error ? (
        <p role="alert" className="text-destructive">
          {frappeErrorMessage(error)}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          You only do this once. You’ll come back to this page.
        </p>
      )}
    </PullsMessage>
  )
}

/** A whole page's notice: what is missing or went wrong, and what to do. */
export function PullsMessage({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <Empty className="flex-1">
      <PageEmptyHeader className="max-w-md">
        <PageEmptyIcon>
          <GitPullRequestIcon />
        </PageEmptyIcon>
        <PageEmptyTitle role="heading" aria-level={1} className="wrap-anywhere">
          {title}
        </PageEmptyTitle>
        {description ? (
          <PageEmptyDescription className="wrap-anywhere">
            {description}
          </PageEmptyDescription>
        ) : null}
      </PageEmptyHeader>
      {children ? <PageEmptyActions>{children}</PageEmptyActions> : null}
    </Empty>
  )
}

export function PullsLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" className="m-auto flex items-center gap-2 p-6 text-sm">
      <Spinner /> {label}
    </p>
  )
}
