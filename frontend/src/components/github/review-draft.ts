import * as React from "react"

import type { Draft, Verdict } from "@/lib/pulls"

const EMPTY_SUMMARY = { body: "", event: "COMMENT" as Verdict }

/**
 * What the reviewer has written and not sent. It is kept above the diff, so
 * neither a reload of it nor another tab loses anything, and only in memory.
 */
export function useReviewDraft() {
  const [drafts, setDrafts] = React.useState<Draft[]>([])
  const [summary, setSummary] = React.useState(EMPTY_SUMMARY)
  return {
    drafts,
    setDrafts,
    summary,
    setSummary,
    dirty: drafts.length > 0 || summary.body.trim() !== "",
    clear: () => {
      setDrafts([])
      setSummary(EMPTY_SUMMARY)
    },
  }
}

export type ReviewDraft = ReturnType<typeof useReviewDraft>
