import { useEffect } from "react"
import type { QueryKey } from "@tanstack/react-query"

import type { Assignee } from "@/lib/assignees"
import { useFrappe, useFrappeGetQuery } from "@/lib/frappe-query"

/**
 * A record page's timeline (Paper: 06d, 07d, 09), as setu/api/timeline.py
 * builds it for any document: its comments close the content column, the rest
 * is the rail's Activity log. An entry is a comment, a logged event
 * from Frappe's Comment records (assignment, attachment, info), a tracked
 * change, or the creation itself.
 */
export type ActivityKind =
  | "comment"
  | "assignment"
  | "attachment"
  | "info"
  | "change"
  | "created"

export interface ActivityEntry {
  id: string
  kind: ActivityKind
  owner: string
  /** ISO datetime with its offset. */
  creation: string
  /** ISO datetime of the last edit on a comment. */
  modified?: string
  /** Whether a comment was edited after it was posted. */
  edited?: boolean
  /** Whether the signed-in user may edit this comment in Envision. */
  can_edit?: boolean
  /** Whether the signed-in user may delete this comment in Envision. */
  can_delete?: boolean
  /**
   * A comment's HTML (sanitised by Frappe when it was saved), an event's
   * plain text, or the labels a change touched. Absent on "created".
   */
  content?: string
  /** The one comment a reply quotes (Paper: Comments 01 to 04). */
  quote?: ActivityQuote | null
  /** A comment synced with the Task's GitHub Issue. */
  github?: ActivityGitHub | null
}

/**
 * Where a synced comment was written. One written on GitHub is saved as the
 * integration user, so its GitHub author is shown instead.
 */
export interface ActivityGitHub {
  origin: "Envision" | "GitHub"
  /** The GitHub login of a comment written there. */
  author_login: string | null
  /** The comment on GitHub, once it exists there. */
  url: string | null
  /**
   * GitHub's copy uses formatting Envision can't keep, so it may only be
   * edited there while the Task still syncs (setu.github.convert.blocks_edit).
   */
  edit_on_github?: boolean
}

/**
 * A copy of the quoted comment, made when the reply was posted, so it keeps
 * the words that were answered after the original is edited or deleted.
 */
export interface ActivityQuote {
  /** The original comment's id, or null once it is deleted. */
  id: string | null
  owner: string
  /** ISO datetime with its offset. */
  creation: string
  /** The original's own HTML, never the quote inside it. */
  content: string
}

export interface Activity {
  /** Newest first. */
  entries: ActivityEntry[]
  users: Record<string, Assignee>
}

/**
 * One subscription per open discussion. Use docinfo_update for comments,
 * assignments and attachments; doc_update refreshes tracked changes too.
 * Do not use the SDK event hook: its cleanup removes other listeners for
 * the same event, and its document listener only watches doc_update.
 */
export function useActivityRealtime(
  doctype: string,
  name: string,
  revalidate: () => Promise<unknown>
) {
  const { socket } = useFrappe()
  useEffect(() => {
    if (!socket) return

    const refresh = () => {
      // Query exposes failures through each query's existing error state.
      void revalidate().catch(() => {})
    }
    const subscribe = () => {
      socket.emit("doc_subscribe", doctype, name)
      // Fetch changes missed while disconnected, including the initial
      // connection if the timeline loaded before the socket was ready.
      refresh()
    }
    const onDocInfo = (event: {
      doc?: { reference_doctype?: string; reference_name?: string }
    }) => {
      if (
        event.doc?.reference_doctype === doctype &&
        event.doc?.reference_name === name
      )
        refresh()
    }
    const onDocUpdate = (event: { doctype?: string; name?: string }) => {
      if (event.doctype === doctype && event.name === name) refresh()
    }

    socket.on("docinfo_update", onDocInfo)
    socket.on("doc_update", onDocUpdate)
    socket.on("connect", subscribe)
    if (socket.connected) subscribe()

    return () => {
      socket.off("docinfo_update", onDocInfo)
      socket.off("doc_update", onDocUpdate)
      socket.off("connect", subscribe)
      if (socket.connected) socket.emit("doc_unsubscribe", doctype, name)
    }
  }, [socket, doctype, name, revalidate])
}

/** One record's timeline, under the key its page invalidates after a save. */
export function useActivity(method: string, name: string, key: QueryKey) {
  return useFrappeGetQuery<{ message: Activity }>(method, { name }, key)
}
