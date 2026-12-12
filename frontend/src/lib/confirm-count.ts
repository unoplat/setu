import type { QueryKey } from "@tanstack/react-query"

import { useFrappeGetQuery } from "@/lib/frappe-query"

/**
 * What a confirm states before something is deleted: "3 linked tasks stay",
 * "2 subtasks are deleted with it". The number is the reason to
 * read the confirm, so it is fetched each time one opens and only shown once
 * that fetch has answered.
 *
 * - The hook lives in the confirm's body, which the dialog mounts only while
 *   it is open (Base UI unmounts a closed popup), so a closed confirm fetches
 *   nothing and no `enabled` flag is needed.
 * - The key names the record, so one record's count never stands in for
 *   another's. `staleTime: 0` makes every mount a fresh request and
 *   `gcTime: 0` drops the answer once the confirm closes.
 * - A count cached from an earlier open is held back while the fresh one is
 *   in flight (`isFetching`): the confirm says "Counting…" rather than a
 *   number that may have changed since.
 */
export function useConfirmCount<T>(
  method: string,
  params: Record<string, string>,
  key: QueryKey
) {
  const { data, error, isFetching, refetch } = useFrappeGetQuery<{
    message: T
  }>(method, params, key, {
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  })
  return {
    /** The fresh answer, or undefined until it arrives. */
    value: data && !isFetching ? data.message : undefined,
    error: isFetching ? undefined : (error ?? undefined),
    retry: () => void refetch(),
  }
}

/** "1 task", "3 tasks". */
export function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`
}
