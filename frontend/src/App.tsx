import { useContext, useEffect } from "react"
import { HotkeysProvider } from "@tanstack/react-hotkeys"
import { RouterProvider } from "@tanstack/react-router"
import {
  FrappeContext,
  FrappeProvider,
  useFrappeAuth,
  type FrappeError,
} from "frappe-react-sdk"

import { EnvisionLogo } from "@/components/envision-logo"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useAccess } from "@/lib/access"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"
import { router } from "./router"

declare global {
  interface Window {
    csrf_token?: string
    frappe_site_name?: string
  }
}

// In `vp dev` the Jinja placeholder in index.html is not rendered; drop it so
// the SDK does not send a bogus CSRF header.
if (window.csrf_token?.includes("{{")) window.csrf_token = undefined

const siteName =
  window.frappe_site_name && !window.frappe_site_name.includes("{{")
    ? window.frappe_site_name
    : import.meta.env.VITE_FRAPPE_SITE || window.location.hostname

export function App() {
  // Keep HTTP and sockets same-origin, including the Vite proxy. Without
  // socketPort the SDK redirects pages with a port to :9000 instead.
  return (
    <FrappeProvider
      enableSocket
      siteName={siteName}
      socketPort={window.location.port || undefined}
    >
      {/* Command bindings (src/lib/commands) are registered through TanStack
          Hotkeys; the provider only sets shared defaults. */}
      <HotkeysProvider defaultOptions={{ hotkeySequence: { timeout: 1500 } }}>
        <RouterWithAuth />
      </HotkeysProvider>
    </FrappeProvider>
  )
}

function RouterWithAuth() {
  // The SDK checks the session once and never again by default. Re-check on
  // window focus so a session that ended elsewhere clears `currentUser` and
  // the next navigation hits the login redirect in `_authenticated`.
  const { currentUser, isLoading: authLoading } = useFrappeAuth({
    revalidateOnFocus: true,
  })
  const {
    access,
    error: accessError,
    isLoading: accessLoading,
    isValidating: accessValidating,
    mutate: mutateAccess,
  } = useAccess(currentUser)
  const frappe = useContext(FrappeContext)
  const axios = frappe?.app.axios
  const socket = frappe?.socket

  // Intercept EnvisionAccessError across every SDK request (SWR GETs,
  // useFrappePostCall mutations, and imperative call.get/post) so mid-session
  // revocation revalidates access immediately rather than waiting for a GET.
  useEffect(() => {
    if (!axios) return
    const id = axios.interceptors.response.use(undefined, (error: unknown) => {
      const payload = (error as { response?: { data?: unknown } } | null)
        ?.response?.data
      if (
        (frappeExceptionType(payload) ?? frappeExceptionType(error)) ===
        "EnvisionAccessError"
      ) {
        void mutateAccess()
      }
      return Promise.reject(error)
    })
    return () => {
      axios.interceptors.response.eject(id)
    }
  }, [axios, mutateAccess])

  useEffect(() => {
    if (authLoading || !socket) return
    if (currentUser) socket.connect()
    else socket.disconnect()
    // Re-authenticate the socket when the signed-in identity changes.
    return () => {
      socket.disconnect()
    }
  }, [socket, currentUser, authLoading])

  // Re-run `_authenticated` route guards if Envision access changes mid-session.
  const hasAccess = access?.hasAccess
  useEffect(() => {
    if (authLoading || (currentUser && (accessLoading || !access))) return
    void router.invalidate()
  }, [authLoading, accessLoading, currentUser, access, hasAccess])

  // Wait for session + access checks so `beforeLoad` guards see the real state.
  if (authLoading || (currentUser && accessLoading)) return null

  // Fail closed when `get_access` fails (offline, 5xx) so the app does not
  // mount the full shell into cascading API errors.
  if (currentUser && !access) {
    return (
      <AccessCheckError
        error={accessError}
        retrying={accessValidating}
        onRetry={() => {
          void mutateAccess()
        }}
      />
    )
  }

  return (
    <RouterProvider
      router={router}
      context={{ auth: { currentUser: currentUser ?? null, access } }}
    />
  )
}

function AccessCheckError({
  error,
  retrying,
  onRetry,
}: {
  error: FrappeError | undefined
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Empty className="max-w-md">
        <EmptyHeader>
          <EmptyMedia>
            <EnvisionLogo className="size-10" />
          </EmptyMedia>
          <EmptyTitle>Couldn&apos;t verify your access</EmptyTitle>
          <EmptyDescription>
            {error
              ? frappeErrorMessage(error)
              : "Check your connection and try again."}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button disabled={retrying} onClick={onRetry}>
              {retrying ? "Checking…" : "Try again"}
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href="/apps" />}
            >
              Go to apps
            </Button>
          </div>
        </EmptyContent>
      </Empty>
    </div>
  )
}
