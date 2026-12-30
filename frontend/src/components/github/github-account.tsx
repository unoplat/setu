import { useQueryClient } from "@tanstack/react-query"

import { useFrappePost } from "@/lib/frappe-query"
import { ExternalLinkIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useGitHubAccount } from "@/lib/github"
import { queryKeys } from "@/lib/query-keys"
import { useGitHubConnect } from "./use-github-connect"

/** Personal authorization is optional and never changes the site's Issue sync. */
export function GitHubAccount() {
  const queryClient = useQueryClient()
  const { data, error, refetch } = useGitHubAccount()
  const connect = useGitHubConnect()
  const disconnect = useFrappePost<{ message: { revoked: boolean } }>(
    "setu.api.github_user.disconnect"
  )
  const account = data?.message
  const busy = connect.pending || disconnect.loading
  const failure = connect.error || disconnect.error

  async function remove() {
    connect.reset()
    const result = await disconnect.call({}).catch(() => null)
    if (!result) return
    // What was read as that account must not outlive it.
    queryClient.removeQueries({ queryKey: queryKeys.github.pulls.all })
    await refetch()
    if (!result.message.revoked) {
      toast.warning(
        "Disconnected here. To revoke access on GitHub, open Settings → Applications → Authorized GitHub Apps."
      )
    }
  }

  if (error) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 text-compact">
        <span role="alert">Couldn’t check your GitHub account.</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void refetch()}
        >
          Retry
        </Button>
      </div>
    )
  }
  if (!account?.available && !account?.login) return null

  return (
    <section
      aria-label="Your GitHub account"
      className="mt-3 grid min-w-0 gap-2 text-compact"
    >
      <p className="font-medium wrap-anywhere" role="status">
        {account.connected
          ? `Connected as @${account.login}`
          : "Your GitHub account"}
      </p>
      <p className="text-muted-foreground">
        {account.connected
          ? "Reviews use your GitHub identity. Disconnecting won’t affect Issue sync."
          : !account.available
            ? "Personal reviews are unavailable on this site. You can still disconnect your account."
            : account.login
              ? `Reconnect @${account.login} to review pull requests.`
              : "Connect to review pull requests as yourself. Issue sync works without a personal account."}
      </p>
      <div className="flex flex-wrap gap-2">
        {account.available ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              disconnect.reset()
              void connect.start()
            }}
          >
            {connect.pending
              ? "Opening GitHub…"
              : account.login
                ? "Reconnect"
                : "Connect GitHub account"}
            <ExternalLinkIcon aria-hidden="true" />
          </Button>
        ) : null}
        {account.login ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void remove()}
          >
            {disconnect.loading ? "Disconnecting…" : "Disconnect my account"}
          </Button>
        ) : null}
      </div>
      {failure ? (
        <p role="alert" className="text-destructive">
          {frappeErrorMessage(failure)}
        </p>
      ) : null}
    </section>
  )
}
