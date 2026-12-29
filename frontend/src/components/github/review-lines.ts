import * as React from "react"
import { processFile } from "@pierre/diffs"

import type { Draft, Review } from "@/lib/pulls"

type FileChange = Review["files"][number]

export function parseFile(file: FileChange) {
  // Render one bounded file at a time, without a global highlighter cache key.
  if (
    !file.patch ||
    file.patch.length > 500_000 ||
    file.patch.split("\n", 5001).length > 5000
  )
    return
  try {
    // The API returns hunks, not a whole diff. Never interpolate a Git filename
    // into a patch header: it may itself contain a newline or hunk marker.
    const diff = processFile(`--- file\n+++ file\n${file.patch}`, {
      throwOnError: true,
    })
    if (!diff?.hunks.length) return
    diff.name = file.filename
    return diff
  } catch {
    // GitHub may omit or truncate a large patch. Don't guess line positions.
    return
  }
}

/** Whether a pending comment still sits on a line of this file's diff. */
export function draftFits(file: FileChange | undefined, draft: Draft) {
  const diff = file && parseFile(file)
  if (!diff) return false
  return diff.hunks.some((h) =>
    draft.side === "LEFT"
      ? draft.line >= h.deletionStart &&
        draft.line < h.deletionStart + h.deletionCount
      : draft.line >= h.additionStart &&
        draft.line < h.additionStart + h.additionCount
  )
}

/**
 * Posts a reply to the thread started by `rootId`, now and outside any review.
 * Resolves to an error message, or undefined once GitHub has it. Null when the
 * reviewer can't reply (closed PR, no edit permission on the project).
 */
export const ReplyContext = React.createContext<
  ((rootId: number, body: string) => Promise<string | undefined>) | null
>(null)
