import type { FrappeError } from "frappe-react-sdk"

/**
 * Human-readable text for a failed Frappe call. `frappe.throw` puts the
 * message in `_server_messages` (JSON list of JSON strings with HTML), and
 * the SDK's `message` is only a generic fallback in that case.
 */
export function frappeErrorMessage(error: FrappeError): string {
  const raw = (error as { _server_messages?: string })._server_messages
  if (raw) {
    try {
      const messages = (JSON.parse(raw) as string[])
        .map((item) => (JSON.parse(item) as { message?: string }).message)
        .filter((text): text is string => Boolean(text))
        .map(stripHtml)
      if (messages.length) return messages.join(" ")
    } catch {
      // Fall through to the generic message.
    }
  }
  return stripHtml(error.message) || "Something went wrong. Try again."
}

/**
 * The server-side exception class (`ProjectHasTasksError`) when Frappe named
 * one, for callers that react to a specific refusal.
 */
export function frappeExceptionType(error: unknown): string | undefined {
  const type = (error as { exc_type?: string } | null)?.exc_type
  return type || undefined
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, "").trim()
}

/**
 * Whether a failed read means "you can't open this here": the record (or
 * its project) is missing, or the user may not read it. Layer 2 answers a
 * project the user is not a member of with a PermissionError and a missing
 * one with DoesNotExistError; both read the same, so neither reveals the
 * other. EnvisionAccessError (no Envision access at all) is left to the
 * app-level `/no-access` redirect, and network failures to their own message.
 */
export function isNotAvailableError(error: unknown): boolean {
  if (!error) return false
  const type = frappeExceptionType(error)
  if (type === "EnvisionAccessError") return false
  if (type === "PermissionError" || type === "DoesNotExistError") return true
  const status = (error as { httpStatus?: number }).httpStatus
  return status === 403 || status === 404
}
