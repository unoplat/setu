import * as React from "react"
import { useFrappePostCall, type FrappeError } from "frappe-react-sdk"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  MailIcon,
  MessageSquareTextIcon,
  UnplugIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useFeedbackStatus, type FeedbackStatus } from "@/lib/feedback"
import { frappeErrorMessage } from "@/lib/frappe-error"

export function FeedbackSettings() {
  const { data, error, isLoading, mutate } = useFeedbackStatus()
  const status = data?.message

  return (
    <section className="grid gap-4" aria-labelledby="feedback-settings-heading">
      <div className="grid gap-1">
        <h2
          id="feedback-settings-heading"
          className="flex items-center gap-2 text-lg font-semibold tracking-tight"
        >
          <MessageSquareTextIcon className="size-5" />
          Feedback
        </h2>
        <p className="text-sm text-muted-foreground">
          Connect this site to Unoplat Support so any Envision user can submit
          bugs, ideas, and feedback directly from the app.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">
          Loading feedback connection…
        </p>
      ) : error ? (
        <div className="grid gap-2">
          <p role="alert" className="text-sm text-destructive">
            {frappeErrorMessage(error)}
          </p>
          <div>
            <Button variant="outline" size="sm" onClick={() => void mutate()}>
              Retry
            </Button>
          </div>
        </div>
      ) : status?.can_manage ? (
        <ManageFeedback status={status} onRefresh={() => mutate()} />
      ) : (
        <p className="text-sm text-muted-foreground">
          An administrator can connect Envision feedback for this site.
        </p>
      )}
    </section>
  )
}

function ManageFeedback({
  status,
  onRefresh,
}: {
  status: FeedbackStatus
  onRefresh: () => Promise<unknown>
}) {
  const startCall = useFrappePostCall<{ message: FeedbackStatus }>(
    "setu.api.feedback.start_enrollment"
  )
  const completeCall = useFrappePostCall<{ message: FeedbackStatus }>(
    "setu.api.feedback.complete_enrollment"
  )
  const disconnectCall = useFrappePostCall<{ message: FeedbackStatus }>(
    "setu.api.feedback.disconnect"
  )

  const [emailDraft, setEmailDraft] = React.useState<string | null>(null)
  const [code, setCode] = React.useState("")
  const [editingEmail, setEditingEmail] = React.useState(false)
  const [confirmingDisconnect, setConfirmingDisconnect] = React.useState(false)
  const [actionError, setActionError] = React.useState<string | null>(null)

  const email = emailDraft ?? status.pending_email ?? status.verified_email ?? ""

  const busy =
    startCall.loading || completeCall.loading || disconnectCall.loading

  async function handleStartEnrollment(event: React.FormEvent) {
    event.preventDefault()
    setActionError(null)
    const trimmed = email.trim()
    if (!trimmed) {
      setActionError("Enter a contact email address.")
      return
    }
    try {
      await startCall.call({ admin_email: trimmed })
      setEmailDraft(trimmed)
      setCode("")
      setEditingEmail(false)
      await onRefresh()
      toast.success(`Verification code sent to ${trimmed}`)
    } catch (err) {
      setActionError(frappeErrorMessage(err as FrappeError))
    }
  }

  async function handleCompleteEnrollment(event: React.FormEvent) {
    event.preventDefault()
    setActionError(null)
    const cleaned = code.replace(/\s+/g, "")
    if (!/^\d{6}$/.test(cleaned)) {
      setActionError("Enter the 6-digit verification code from your email.")
      return
    }
    try {
      await completeCall.call({ code: cleaned })
      setEmailDraft(null)
      setCode("")
      setEditingEmail(false)
      await onRefresh()
      toast.success("Envision feedback connected to Unoplat Support.")
    } catch (err) {
      setActionError(frappeErrorMessage(err as FrappeError))
    }
  }

  async function handleDisconnect() {
    setActionError(null)
    try {
      await disconnectCall.call({})
      setConfirmingDisconnect(false)
      setEmailDraft(null)
      setCode("")
      setEditingEmail(false)
      await onRefresh()
      toast.success("Feedback connection disconnected.")
    } catch (err) {
      setActionError(frappeErrorMessage(err as FrappeError))
    }
  }

  const showPendingForm =
    status.status === "Pending" && !editingEmail && !status.site_binding_mismatch
  const showConnectedCard =
    status.connected && !status.site_binding_mismatch && !editingEmail

  return (
    <div className="grid gap-4">
      {status.site_binding_mismatch ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="grid gap-1">
            <p className="font-medium text-destructive">
              Site copy or restore detected
            </p>
            <p className="text-muted-foreground">
              This site’s name, database, or encryption key differs from when
              feedback was connected. Feedback submission is paused so this
              environment cannot post under another site’s identity. Reconnect
              below with a new verification code.
            </p>
          </div>
        </div>
      ) : null}

      {showConnectedCard ? (
        <div className="grid gap-4 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2Icon className="size-4 text-success" />
              <span className="font-medium">Connected to Unoplat Support</span>
              <Badge variant="secondary">Active</Badge>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmingDisconnect(true)}
            >
              <UnplugIcon className="size-3.5" />
              Disconnect
            </Button>
          </div>

          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">
                Verified support email
              </dt>
              <dd className="font-medium">{status.verified_email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Support endpoint</dt>
              <dd className="truncate font-mono text-xs">
                {status.intake_url ?? "—"}
              </dd>
            </div>
            {status.connected_by ? (
              <div>
                <dt className="text-xs text-muted-foreground">Connected by</dt>
                <dd>{status.connected_by}</dd>
              </div>
            ) : null}
            {status.connected_on ? (
              <div>
                <dt className="text-xs text-muted-foreground">Connected on</dt>
                <dd>{status.connected_on}</dd>
              </div>
            ) : null}
          </dl>

          <p className="text-xs text-muted-foreground">
            Any signed-in Envision user can now submit feedback from the sidebar
            or Search palette. Support replies go to{" "}
            <span className="font-medium text-foreground">
              {status.verified_email}
            </span>
            .
          </p>
        </div>
      ) : showPendingForm ? (
        <form
          onSubmit={handleCompleteEnrollment}
          className="grid gap-4 rounded-xl border p-4"
        >
          <div className="grid gap-1">
            <div className="flex items-center gap-2">
              <MailIcon className="size-4 text-muted-foreground" />
              <span className="font-medium">Enter verification code</span>
              <Badge variant="outline">Pending</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              We sent a 6-digit verification code to{" "}
              <span className="font-medium text-foreground">
                {status.pending_email}
              </span>
              . Paste it below within 15 minutes to activate feedback on this
              site.
            </p>
          </div>

          <Field>
            <FieldLabel htmlFor="feedback-verification-code">
              6-digit verification code
            </FieldLabel>
            <Input
              id="feedback-verification-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              disabled={busy}
              className="max-w-48"
            />
          </Field>

          {actionError ? <FieldError>{actionError}</FieldError> : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={busy}>
              {completeCall.loading ? "Verifying…" : "Verify & connect"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setActionError(null)
                setEditingEmail(true)
              }}
            >
              Change email / resend
            </Button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleStartEnrollment}
          className="grid gap-4 rounded-xl border p-4"
        >
          <div className="grid gap-1">
            <span className="font-medium">
              {status.site_binding_mismatch
                ? "Reconnect to Unoplat Support"
                : "Connect to Unoplat Support"}
            </span>
            <p className="text-sm text-muted-foreground">
              Verify a support contact email once to issue a revocable token for
              this site. Support replies for feedback submitted from this site
              are sent to this address.
            </p>
          </div>

          <Field>
            <FieldLabel htmlFor="feedback-admin-email">
              Support contact email
            </FieldLabel>
            <Input
              id="feedback-admin-email"
              type="email"
              autoComplete="email"
              placeholder="support@yourcompany.com"
              value={email}
              onChange={(event) => setEmailDraft(event.target.value)}
              disabled={busy}
              className="max-w-md"
            />
            {status.intake_url ? (
              <FieldDescription>
                Connects to <span className="font-mono">{status.intake_url}</span>
              </FieldDescription>
            ) : null}
          </Field>

          {actionError ? <FieldError>{actionError}</FieldError> : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={busy}>
              {startCall.loading ? "Sending code…" : "Send verification code"}
            </Button>
            {editingEmail && status.status === "Pending" ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setActionError(null)
                  setEditingEmail(false)
                }}
              >
                Back to code entry
              </Button>
            ) : null}
          </div>
        </form>
      )}

      {actionError && showConnectedCard ? (
        <FieldError>{actionError}</FieldError>
      ) : null}

      <AlertDialog
        open={confirmingDisconnect}
        onOpenChange={setConfirmingDisconnect}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect feedback?</AlertDialogTitle>
            <AlertDialogDescription>
              This revokes this site’s feedback token and hides Submit feedback
              from Envision users until an administrator connects again.
              Existing tickets in Unoplat Support are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnectCall.loading}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={disconnectCall.loading}
              onClick={() => void handleDisconnect()}
            >
              {disconnectCall.loading ? "Disconnecting…" : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
