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
      if (messages.length) return messages.map(shorten).join(" ")
    } catch {
      // Fall through to the generic message.
    }
  }
  return shorten(stripHtml(error.message)) || "Something went wrong. Try again."
}

/**
 * Frappe's own messages that repeat the whole value back, cut to what the
 * reader needs: "Subject: '…' (144) will get truncated, as max characters
 * allowed is 140" becomes "Subject can be at most 140 characters."
 */
function shorten(text: string): string {
  const tooLong =
    /^(.+?):\s.*will get truncated, as max characters allowed is (\d+)/s.exec(
      text
    )
  if (tooLong) return `${tooLong[1]} can be at most ${tooLong[2]} characters.`
  return text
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
 * app-level `/no-access` redirect, a signed-out session to the login redirect
 * (`mayBeSignedOut`), and network failures to their own message.
 */
export function isNotAvailableError(error: unknown): boolean {
  if (!error) return false
  const type = frappeExceptionType(error)
  // Only these two refusals mean "missing, or not a member". Any other named
  // error (EnvisionAccessError and the other Envision* errors, an expired
  // session's CSRFTokenError or SessionExpired) is not about this project.
  if (type) return type === "PermissionError" || type === "DoesNotExistError"
  return (error as { httpStatus?: number }).httpStatus === 404
}

/**
 * Whether a refusal may mean the session ended (signed out in another tab,
 * expired): any 401 or 403. Frappe answers an expired session as Guest, so it
 * looks like a PermissionError; the caller re-checks who is signed in, and a
 * signed-out tab is sent to the login page instead of "Project not available".
 */
export function mayBeSignedOut(error: unknown): boolean {
  const status =
    (error as { httpStatus?: number; response?: { status?: number } } | null)
      ?.httpStatus ??
    (error as { response?: { status?: number } } | null)?.response?.status
  return status === 401 || status === 403
}
