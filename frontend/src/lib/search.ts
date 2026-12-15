import * as React from "react"

import { useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

/**
 * Search across projects for the ⌘K dialog (setu/api/search.py). Tasks,
 * modules and milestones match on their title or description; links on their
 * name, description, type and host (never the rest of the address). The
 * dialog shows them grouped by kind, in `RECORD_GROUPS` order.
 */

export type RecordType = "task" | "module" | "milestone" | "link" | "message"

/** A stretch of the description, `match` where the query was found. */
export interface ExcerptPart {
  text: string
  match: boolean
}

export interface SearchResult {
  type: RecordType
  name: string
  title: string
  project: string
  project_name: string | null
  /** A Task's type (Story, Task or Bug); absent for any other kind. */
  task_type?: string | null
  /** ERPNext's Task status; null for a module, milestone or link. */
  status: string | null
  /** A link's host or type match reports as "description". */
  matched_in: ("title" | "description")[]
  excerpt: ExcerptPart[]
  /** A link's host, its type's name and that type's icon key. */
  host?: string | null
  link_type_name?: string | null
  category?: string
  is_archived?: boolean
  icon?: string | null
}

export interface SearchResponse {
  results: SearchResult[]
  /** The index is still being built, so nothing could be searched yet. */
  indexing: boolean
  /** Set when nothing matched as typed and a spelling fix found results. */
  corrected_query: string | null
}

/** The server searches from the second letter (MIN_QUERY_LENGTH there too). */
export const MIN_QUERY_LENGTH = 2

export const RECORD_GROUPS: readonly { type: RecordType; heading: string }[] = [
  { type: "task", heading: "Tasks" },
  { type: "module", heading: "Modules" },
  { type: "milestone", heading: "Milestones" },
  { type: "link", heading: "Links" },
  { type: "message", heading: "Messages" },
]

export function isSearchable(query: string): boolean {
  return query.trim().length >= MIN_QUERY_LENGTH
}

/**
 * `text` split where the words of `terms` (two letters or more) appear, as
 * excerpt parts, for a title the server returns without match ranges.
 * Longer words are tried first, so "de demo" marks all of "demo".
 */
export function matchParts(text: string, terms: string): ExcerptPart[] {
  const words = terms
    .split(/\s+/)
    .filter((word) => word.length >= 2)
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (!words.length) return [{ text, match: false }]
  return text
    .split(new RegExp(`(${words.join("|")})`, "gi"))
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((part) => part.text !== "")
}

/** A result's cmdk value: its kind and name. */
export function recordValue(result: SearchResult): string {
  return `${result.type}:${result.name}`
}

/** Results by kind, in the dialog's order, leaving out empty kinds. */
export function groupResults(results: readonly SearchResult[]) {
  return RECORD_GROUPS.map((group) => ({
    ...group,
    results: results.filter((result) => result.type === group.type),
  })).filter((group) => group.results.length > 0)
}

/**
 * Whether a project or action named `title` should lead the results: one of
 * its words starts with the query ("set" → "Go to Settings"), or the whole
 * query appears in it when the query has several words.
 */
export function nameLeads(title: string, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return false
  const name = title.toLocaleLowerCase()
  if (/\s/.test(needle)) return name.includes(needle)
  return name.split(/\s+/).some((word) => word.startsWith(needle))
}

// While the index is being built, the dialog asks again this often.
const INDEXING_RETRY_MS = 5000

// Within one opening of the dialog a query is asked for once (it never goes
// stale), so typing back to it reuses the answer; the dialog forgets every
// answer as it opens (SEARCH_KEYS). A query on screen is asked again when the
// window regains focus, so edits made meanwhile can show up.
// Query's keepPreviousData is not used: its kept answer outlives openings and
// would stand in for the current query's own (see useRecordSearch).
// On a phone, focus is not refetched: iOS reports it each time its keyboard
// closes (useRecordSearch's `revalidateOnFocus`).

/** Every cached search answer, which the dialog resets as it opens. */
export const SEARCH_KEYS = queryKeys.search.all

/**
 * The answer for `query`, asked once typing has settled.
 *
 * - The last answer stays on screen while the next query loads, so the list
 *   does not flash empty between keystrokes, but only within the opening it
 *   arrived in: `opening` changes each time the dialog opens.
 * - An "indexing" answer is asked again every INDEXING_RETRY_MS until the
 *   index is ready, read from this query's own latest answer. Query skips
 *   these retries while the tab is hidden.
 */
export function useRecordSearch(
  query: string,
  opening: number,
  {
    revalidateOnFocus = true,
  }: {
    /**
     * Envision, phones: false, since iOS reports focus each time its
     * keyboard closes and every one would ask the server again.
     */
    revalidateOnFocus?: boolean
  } = {}
) {
  const text = query.trim()
  const search = useFrappeGetQuery<{ message: SearchResponse }>(
    "setu.api.search.search",
    { text },
    queryKeys.search.query(text),
    {
      // Nothing is fetched below the second letter.
      enabled: isSearchable(text),
      staleTime: Infinity,
      refetchOnWindowFocus: revalidateOnFocus ? "always" : false,
      refetchInterval: (query) =>
        query.state.data?.message.indexing ? INDEXING_RETRY_MS : false,
    }
  )
  // This key's own answer: without keepPreviousData, never another query's.
  const answer = search.data?.message

  // Follows the answer during render, so the kept answer committed with it
  // always belongs to the current key and opening.
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [kept, setKept] = React.useState<{
    opening: number
    answer: SearchResponse
  }>()
  if (answer && (kept?.answer !== answer || kept.opening !== opening)) {
    setKept({ opening, answer })
  }

  return {
    response: answer ?? (kept?.opening === opening ? kept.answer : undefined),
    isLoading: search.isLoading,
    error: search.error,
    /** Asks the server again for the current query (Try again). */
    retry: () => void search.refetch(),
  }
}
