import { useEffect, useRef } from "react"
import { HotkeysProvider } from "@tanstack/react-hotkeys"
import { QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import { RouterProvider } from "@tanstack/react-router"
import { FrappeProvider } from "frappe-react-sdk"

import { useCurrentUser } from "@/lib/auth"
import { useFrappe } from "@/lib/frappe-query"
import { queryClient } from "@/lib/query-client"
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
        {/* Command bindings (src/lib/commands) are registered through TanStack
            Hotkeys; the provider only sets shared defaults. */}
        <HotkeysProvider defaultOptions={{ hotkeySequence: { timeout: 1500 } }}>
          <RouterWithAuth />
        </HotkeysProvider>
      </FrappeProvider>
      {import.meta.env.DEV ? (
        <ReactQueryDevtools buttonPosition="bottom-left" />
      ) : null}
    </QueryClientProvider>
  )
}

function RouterWithAuth() {
  // Re-checked on window focus (useCurrentUser), so a session that ended
  // elsewhere clears `currentUser` and the next navigation hits the login
  // redirect in `_authenticated`.
  const { currentUser, isLoading } = useCurrentUser()
  const { socket } = useFrappe()
  useEffect(() => {
    if (isLoading || !socket) return
    if (currentUser) socket.connect()
    else socket.disconnect()
    // Re-authenticate the socket when the signed-in identity changes.
    return () => {
      socket.disconnect()
    }
  }, [socket, currentUser, isLoading])
  // Re-run the route guards once the new identity has reached the router's
  // context (RouterProvider applies it while rendering, so after this
  // render): a sign-out here or a session that ended elsewhere redirects to
  // the login page instead of waiting for the next navigation.
  const shownUser = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (isLoading) return
    if (shownUser.current !== undefined && shownUser.current !== currentUser) {
      void router.invalidate()
    }
    shownUser.current = currentUser
  }, [currentUser, isLoading])
  // Wait for the session check so `beforeLoad` guards see the real state.
  if (isLoading) return null
  return (
    <RouterProvider
      router={router}
      context={{ auth: { currentUser }, queryClient }}
    />
  )
}
