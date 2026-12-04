import * as React from "react"
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryFilters,
  type QueryKey,
  type UseQueryOptions,
} from "@tanstack/react-query"
import {
  FrappeContext,
  type FrappeConfig,
  type FrappeError,
} from "frappe-react-sdk"

/**
 * Thin TanStack Query wrappers over the Frappe client that FrappeProvider
 * holds (axios with the session cookie, `X-Frappe-CSRF-Token` and
 * `X-Frappe-Site-Name`). The provider is only the client now: no SWR hook of
 * the SDK is used, so the app has one cache (lib/query-client.ts).
 *
 * Failures keep the SDK's Frappe error shape (`message`, `exc_type`,
 * `_server_messages`, `httpStatus`), which lib/frappe-error.ts reads.
 */

/** The Frappe client from FrappeProvider (`call`, `db`, `auth`, `socket`). */
export function useFrappe(): FrappeConfig {
  const frappe = React.useContext(FrappeContext)
  if (!frappe) throw new Error("useFrappe must be used inside FrappeProvider")
  return frappe
}

type QueryParams = Record<string, unknown> | undefined

type ExtraQueryOptions<T> = Omit<
  UseQueryOptions<T, FrappeError, T, QueryKey>,
  "queryKey" | "queryFn"
>

/**
 * A GET of a whitelisted method, cached under `queryKey`. The response is
 * kept as Frappe sends it (`{ message }`), as the SDK's GET hook did. Pass
 * `enabled: false` (or leave a required param out) to skip the call.
 */
export function useFrappeGetQuery<T>(
  method: string,
  params: QueryParams,
  queryKey: QueryKey,
  options?: ExtraQueryOptions<T>
) {
  const { call } = useFrappe()
  return useQuery<T, FrappeError, T, QueryKey>({
    queryKey,
    queryFn: () => call.get<T>(method, params),
    ...options,
  })
}

/** A document read with `frappe.client` (`/api/resource/<doctype>/<name>`). */
export function useFrappeDoc<T>(doctype: string, name: string | null) {
  const { db } = useFrappe()
  return useQuery({
    queryKey: ["doc", doctype, name ?? ""] as const,
    queryFn: () => db.getDoc<T>(doctype, name ?? undefined),
    enabled: Boolean(name),
  })
}

/**
 * A POST to a whitelisted method as a TanStack mutation, with the shape
 * call sites used from the SDK's POST hook: `call(params)` resolves to the
 * response and rejects with the Frappe error, which `error` also holds until
 * the next call or `reset()`.
 */
export function useFrappePost<T>(method: string) {
  const { call } = useFrappe()
  const mutation = useMutation<
    T,
    FrappeError,
    Record<string, unknown> | undefined
  >({
    mutationKey: ["frappe", method],
    mutationFn: (params) => call.post<T>(method, params),
  })
  return {
    call: mutation.mutateAsync,
    loading: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  }
}

/**
 * Marks queries stale and refetches the ones on screen; resolves once those
 * refetches settle. Takes a key (prefix match, so `queryKeys.tasks.all`
 * reaches every Board and Task page) or full filters (a predicate, `exact`).
 * The replacement for SWR's `mutate(key)` revalidation.
 */
export function useInvalidate() {
  const queryClient = useQueryClient()
  return React.useCallback(
    (target: QueryKey | QueryFilters) =>
      queryClient.invalidateQueries(
        isQueryKey(target) ? { queryKey: target } : target
      ),
    [queryClient]
  )
}

function isQueryKey(target: QueryKey | QueryFilters): target is QueryKey {
  return Array.isArray(target)
}
