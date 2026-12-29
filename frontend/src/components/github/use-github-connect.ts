import * as React from "react"
import { toast } from "sonner"

import { useFrappePost } from "@/lib/frappe-query"
import { useGitHubAccount } from "@/lib/github"

/**
 * Connects the user's own GitHub account: `start` leaves for GitHub, which
 * comes back to this page. Mounted, it also reports a return that failed.
 */
export function useGitHubConnect() {
  const { refetch } = useGitHubAccount()
  const { call, loading, error, reset } = useFrappePost<{
    message: { url: string }
  }>("setu.api.github_user.connect")
  const [leaving, setLeaving] = React.useState(false)

  React.useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get("github_account") === "failed") {
      toast.error(
        "GitHub didn’t connect. Try again with the same account or ask an Envision Administrator to check the callback URL."
      )
      url.searchParams.delete("github_account")
      window.history.replaceState(window.history.state, "", url)
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setLeaving(false)
        void refetch()
      }
    }
    window.addEventListener("pageshow", restore)
    return () => window.removeEventListener("pageshow", restore)
  }, [refetch])

  async function start() {
    const result = await call({ return_to: window.location.pathname }).catch(
      () => null
    )
    if (!result) return
    const url = new URL(result.message.url)
    if (
      url.origin !== "https://github.com" ||
      url.pathname !== "/login/oauth/authorize"
    ) {
      toast.error("Unexpected GitHub authorization address.")
      return
    }
    setLeaving(true)
    window.location.assign(url.href)
  }

  return { start, pending: leaving || loading, error, reset }
}
