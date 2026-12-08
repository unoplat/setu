import { useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

export const FEEDBACK_STATUS_KEY = queryKeys.feedback.status
export const FEEDBACK_MAX_CHARS = 3000

export type FeedbackType = "Bug" | "Idea" | "Other"

export const FEEDBACK_TYPES: readonly FeedbackType[] = ["Bug", "Idea", "Other"]

export interface FeedbackStatus {
  connected: boolean
  status: "Disconnected" | "Pending" | "Connected"
  can_manage: boolean
  site_binding_mismatch: boolean
  verified_email?: string | null
  pending_email?: string | null
  connected_by?: string | null
  connected_on?: string | null
  intake_url?: string | null
}

export interface FeedbackSubmitResult {
  ticket: string
  subject: string
}

export function useFeedbackStatus() {
  return useFrappeGetQuery<{ message: FeedbackStatus }>(
    "setu.api.feedback.get_feedback_status",
    undefined,
    FEEDBACK_STATUS_KEY
  )
}

const ZERO_WIDTH_RE = /(?:\u200b|\u200c|\u200d|\ufeff)/g
const WHITESPACE_RE = /\s+/g

/**
 * Extract normalized visible text from editor HTML, matching
 * `setu.feedback.content.normalize_visible_text` on the server.
 */
export function extractVisibleFeedbackText(html: string): string {
  if (!html) return ""
  const doc = new DOMParser().parseFromString(html, "text/html")
  for (const node of doc.body.querySelectorAll("script, style")) {
    node.remove()
  }
  const raw = doc.body.textContent ?? ""
  return raw
    .replace(/\u00a0/g, " ")
    .replace(ZERO_WIDTH_RE, "")
    .replace(WHITESPACE_RE, " ")
    .trim()
}

/** Count Unicode code points of normalized visible text. */
export function countVisibleFeedbackChars(html: string): number {
  const text = extractVisibleFeedbackText(html)
  return text ? Array.from(text).length : 0
}

/** Whether the draft contains visible text, an uploaded image, or an HTTPS image link. */
export function hasFeedbackContent(html: string): boolean {
  if (!html) return false
  if (countVisibleFeedbackChars(html) > 0) return true
  if (!html.toLowerCase().includes("<img")) return false
  const doc = new DOMParser().parseFromString(html, "text/html")
  for (const img of doc.body.querySelectorAll("img[src]")) {
    const src = (img.getAttribute("src") ?? "").trim()
    if (/^data:image\//i.test(src)) {
      return true
    }
    try {
      const parsed = new URL(src)
      if (parsed.protocol === "https:" && parsed.hostname.includes(".")) {
        return true
      }
    } catch {
      // Ignore invalid or relative URLs.
    }
  }
  return false
}

export function newFeedbackSubmissionId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID()
  }
  // Fallback RFC 4122 v4 UUID using Web Crypto.
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
