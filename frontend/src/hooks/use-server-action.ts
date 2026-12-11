import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"

import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappePost } from "@/lib/frappe-query"

/**
 * One whitelisted method run as a user action (a button, not a form): the
 * call, whether it is running and its refusal live together here, so a
 * component does not keep its own `running` / `actionError` state beside
 * `useFrappePost`. Forms submit through TanStack Form instead
 * (`@/lib/form`), with server errors in its error map.
 *
 * - `run` never rejects. It resolves to the response, or `undefined` when the
 *   call (or `onSuccess`) failed or another run was still going.
 * - `loading` stays true until `onSuccess` settles, so a refresh after the
 *   call keeps the buttons off as well.
 * - `error` is the human-readable message (`frappeErrorMessage`) of the last
 *   failure; the next run, or `clearError`, removes it.
 */
export interface ServerAction<TResult, TParams> {
  run: (
    params: TParams,
    options?: ServerActionOptions<TResult>
  ) => Promise<TResult | undefined>
  loading: boolean
  error: string | null
  clearError: () => void
}

export interface ServerActionOptions<TResult> {
  /** Runs after the call succeeds; a throw here shows as `error` too. */
  onSuccess?: (result: TResult) => unknown
  /** Runs after a failure, once `error` is set (to refetch, for example). */
  onError?: (message: string) => void
}

export function useServerAction<
  TResult,
  TParams extends Record<string, unknown> = Record<string, unknown>,
>(method: string): ServerAction<TResult, TParams> {
  const { call } = useFrappePost<TResult>(method)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  // State lags a render behind; the ref refuses a second click at once.
  const running = React.useRef(false)

  const run = React.useCallback(
    async (params: TParams, options?: ServerActionOptions<TResult>) => {
      if (running.current) return undefined
      running.current = true
      setLoading(true)
      setError(null)
      try {
        const result = await call(params)
        await options?.onSuccess?.(result)
        return result
      } catch (failure) {
        const message = actionErrorMessage(failure)
        setError(message)
        options?.onError?.(message)
        return undefined
      } finally {
        running.current = false
        setLoading(false)
      }
    },
    [call]
  )

  const clearError = React.useCallback(() => setError(null), [])

  return { run, loading, error, clearError }
}

function actionErrorMessage(failure: unknown): string {
  return typeof failure === "object" && failure !== null && "message" in failure
    ? frappeErrorMessage(failure as FrappeError)
    : "Something went wrong. Try again."
}
