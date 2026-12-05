import { QueryClient } from "@tanstack/react-query"
import type { FrappeError } from "frappe-react-sdk"

/**
 * The app's one TanStack Query cache. Every server read goes through it
 * (lib/frappe-query.ts), so a save, a realtime event or a sign-out reaches
 * every screen through the same keys (lib/query-keys.ts).
 *
 * The defaults keep what SWR did before the move:
 * - A query is refetched when its screen mounts, when the window regains
 *   focus and on reconnect. The short `staleTime` stands in for SWR's 2s
 *   deduping, so several components mounting at once share one request.
 * - A failure Frappe answered with a 4xx (permission, not found, validation)
 *   is not retried: asking again gives the same answer. Network failures and
 *   5xx are retried twice.
 * - Mutations are never retried; a save that failed is reported instead.
 *
 * Client-only app (no SSR), so one module-level client is safe
 * (router-query composition skill: per-request clients are an SSR concern).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (failureCount, error) => failureCount < 2 && !isClientError(error),
    },
    mutations: {
      retry: false,
    },
  },
})

function isClientError(error: unknown): boolean {
  const status = (error as Partial<FrappeError> | null)?.httpStatus
  return typeof status === "number" && status >= 400 && status < 500
}

declare module "@tanstack/react-query" {
  interface Register {
    // The SDK rejects with Frappe's error shape (`message`, `exc_type`,
    // `_server_messages`, `httpStatus`), which lib/frappe-error.ts reads.
    defaultError: FrappeError
  }
}
