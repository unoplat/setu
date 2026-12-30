import { useEffect, useRef } from "react"
import { HotkeysProvider } from "@tanstack/react-hotkeys"
import { QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import { RouterProvider } from "@tanstack/react-router"
import {
  FrappeProvider,
  type FrappeConfig,
  type FrappeError,
} from "frappe-react-sdk"

import { EnvisionLogo } from "@/components/envision-logo"
import { PushBridge } from "@/components/push/push-bridge"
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
import { useCurrentUser } from "@/lib/auth"
import { COMMANDS, saveHotkeys, useSavedHotkeys } from "@/lib/commands"
import {
  frappeErrorMessage,
  frappeExceptionType,
  mayBeSignedOut,
} from "@/lib/frappe-error"
import { useFrappe } from "@/lib/frappe-query"
import { queryClient } from "@/lib/query-client"
import { queryKeys } from "@/lib/query-keys"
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
  // FrappeProvider is only the Frappe client (axios with the session cookie
  // and CSRF header, and the realtime socket). Every server read is cached
  // by TanStack Query (lib/query-client.ts), not the SDK's SWR hooks.
  // Keep HTTP and sockets same-origin, including the Vite proxy. Without
  // socketPort the SDK redirects pages with a port to :9000 instead.
  return (
    <QueryClientProvider client={queryClient}>
      <FrappeProvider
        enableSocket
        siteName={siteName}
        socketPort={window.location.port || undefined}
      >
        <CommandProvider>
          <RouterWithAuth />
        </CommandProvider>
      </FrappeProvider>
      {import.meta.env.DEV ? (
        <ReactQueryDevtools buttonPosition="bottom-left" />
      ) : null}
    </QueryClientProvider>
  )
}

function CommandProvider({ children }: { children: React.ReactNode }) {
  const customHotkeys = useSavedHotkeys()
  return (
    <HotkeysProvider
      appHotkeys={COMMANDS}
      customHotkeys={customHotkeys}
      onCustomHotkeysChange={saveHotkeys}
      defaultOptions={{
        hotkey: {
          timeout: 1500,
          ignoreDefaultPrevented: true,
          conflictBehavior: "allow",
        },
      }}
    >
      {children}
    </HotkeysProvider>
  )
}

// Hidden longer than Frappe's Socket.IO ping interval plus timeout (25 s +
// 20 s): the connection may have died while the page was suspended without
// the client noticing, since its timers were paused too.
const STALE_SOCKET_AFTER_MS = 45_000

type FrappeSocket = NonNullable<FrappeConfig["socket"]>

/**
 * Bring the realtime socket back when the page is shown again. Phones (an
 * installed app on iOS most of all) suspend a background page, which can
 * leave a socket that looks connected but no longer receives anything.
 * Reconnecting fires each listener's `connect` handler, which refetches what
 * was missed (src/lib/activity.ts, src/lib/inbox.ts, src/lib/members.ts).
 */
function useReconnectOnResume(
  socket: FrappeSocket | undefined,
  signedIn: boolean
) {
  useEffect(() => {
    if (!socket || !signedIn) return
    let hiddenAt: number | null =
      document.visibilityState === "hidden" ? Date.now() : null
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now()
        return
      }
      const hiddenFor = hiddenAt === null ? 0 : Date.now() - hiddenAt
      hiddenAt = null
      if (!socket.connected) socket.connect()
      else if (hiddenFor > STALE_SOCKET_AFTER_MS) {
        socket.disconnect()
        socket.connect()
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [socket, signedIn])
}

/** Where a clicked notification leads (PushBridge). */
function openPath(path: string) {
  void router.navigate({
    // The router takes its /envision base path off a href.
    href: path,
    // The comments scroll to the one linked once they are there (inboxLink).
    hashScrollIntoView: false,
  })
}

function RouterWithAuth() {
  // Re-checked on window focus (useCurrentUser), so a session that ended
  // elsewhere clears `currentUser` and the next navigation hits the login
  // redirect in `_authenticated`. TanStack Query's focus revalidation also
  // fires on `visibilitychange`, which is what an installed app on iOS gets
  // when it comes back from the app switcher.
  const { currentUser, isLoading: authLoading } = useCurrentUser()
  const {
    access,
    error: accessError,
    isLoading: accessLoading,
    isFetching: accessValidating,
    refetch: refetchAccess,
  } = useAccess(currentUser)
  const { app, socket } = useFrappe()
  const axios = app.axios

  // Intercept EnvisionAccessError across every SDK request (queries,
  // mutations, and imperative call.get/post) so mid-session revocation
  // revalidates access immediately rather than waiting for a GET.
  useEffect(() => {
    const id = axios.interceptors.response.use(undefined, (error: unknown) => {
      const payload = (error as { response?: { data?: unknown } } | null)
        ?.response?.data
      if (
        (frappeExceptionType(payload) ?? frappeExceptionType(error)) ===
        "EnvisionAccessError"
      ) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.auth.accessAll,
        })
      }
      // A 401/403 may be an expired session, which Frappe answers as Guest:
      // re-check who is signed in, so a signed-out tab goes to the login page
      // (the guard below) rather than showing "Project not available".
      if (mayBeSignedOut(error)) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.auth.currentUser,
        })
      }
      return Promise.reject(error)
    })
    return () => {
      axios.interceptors.response.eject(id)
    }
  }, [axios])

  useEffect(() => {
    if (authLoading || !socket) return
    if (currentUser) socket.connect()
    else socket.disconnect()
    // Re-authenticate the socket when the signed-in identity changes.
    return () => {
      socket.disconnect()
    }
  }, [socket, currentUser, authLoading])
  useReconnectOnResume(socket, Boolean(currentUser) && !authLoading)

  // Re-run the route guards once a new identity or Envision access state has
  // reached the router's context (RouterProvider applies it while rendering,
  // so after this render): a sign-out, expired session, or mid-session access
  // revocation redirects immediately instead of waiting for the next navigation.
  const hasAccess = access?.hasAccess
  const shownAuth = useRef<{
    user: string | null
    hasAccess: boolean | undefined
  } | null>(null)
  useEffect(() => {
    if (authLoading || (currentUser && (accessLoading || !access))) return
    if (
      shownAuth.current !== null &&
      (shownAuth.current.user !== currentUser ||
        shownAuth.current.hasAccess !== hasAccess)
    ) {
      void router.invalidate()
    }
    shownAuth.current = { user: currentUser, hasAccess }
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
          void refetchAccess()
        }}
      />
    )
  }
  return (
    <>
      {currentUser && access ? (
        <PushBridge
          user={currentUser}
          hasAccess={access.hasAccess}
          openPath={openPath}
        />
      ) : null}
      <RouterProvider
        router={router}
        context={{ auth: { currentUser, access }, queryClient }}
      />
    </>
  )
}

function AccessCheckError({
  error,
  retrying,
  onRetry,
}: {
  error: FrappeError | null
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
