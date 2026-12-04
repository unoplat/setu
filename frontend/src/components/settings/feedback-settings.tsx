import * as React from "react"
import { useStore } from "@tanstack/react-form"
import type { FrappeError } from "frappe-react-sdk"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  MailIcon,
  MessageSquareTextIcon,
  SendIcon,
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useCurrentUser } from "@/lib/auth"
import { useFeedbackStatus, type FeedbackStatus } from "@/lib/feedback"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappePost } from "@/lib/frappe-query"

import {
  enrollEmailFormOptions,
  enrollEmailSchema,
  formErrorMessage,
  serverError,
  submitOnce,
  useAppForm,
  verifyCodeFormOptions,
  verifyCodeSchema,
} from "./feedback-settings-form"
import {
  RESEND_COOLDOWN_MS,
  useFeedbackEditingEmail,
  useFeedbackResendAvailableAt,
  useFeedbackSettingsActions,
} from "./feedback-settings-store"

export function FeedbackSettings() {
  const { data, error, isLoading, refetch } = useFeedbackStatus()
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
          Let anyone on your team send bugs, ideas, and questions to Unoplat
          Support from inside Envision. Connect this site once to turn it on.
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
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        </div>
      ) : status?.can_manage ? (
        <ManageFeedback status={status} onRefresh={() => refetch()} />
      ) : (
        <p className="text-sm text-muted-foreground">
          An administrator can connect Envision feedback for this site.
        </p>
      )}
    </section>
  )
}

// `currentUser` is the Frappe user name. Only pre-fill it when it is a real
// mailbox: not the built-in Administrator account or seeded example users.
function prefillableEmail(user: string | null | undefined) {
  if (!user || user === "Administrator") return null
  if (!user.includes("@") || user.toLowerCase().endsWith("@example.com")) {
    return null
  }
  return user
}

type Refresh = () => Promise<unknown>

/**
 * Which card Settings → Feedback shows (Paper: submit-feedback 05–07),
 * derived from the server status and whether the admin is changing email.
 * A copied or restored site (`site_binding_mismatch`) always re-enrolls.
 */
function feedbackPhase(
  status: FeedbackStatus,
  editingEmail: boolean
): "connected" | "pending" | "enroll" {
  if (status.site_binding_mismatch || editingEmail) return "enroll"
  if (status.connected) return "connected"
  if (status.status === "Pending") return "pending"
  return "enroll"
}

function ManageFeedback({
  status,
  onRefresh,
}: {
  status: FeedbackStatus
  onRefresh: Refresh
}) {
  const editingEmail = useFeedbackEditingEmail()
  const phase = feedbackPhase(status, editingEmail)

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

      {phase === "connected" ? (
        <ConnectedCard status={status} onRefresh={onRefresh} />
      ) : phase === "pending" ? (
        <VerifyCodeForm status={status} onRefresh={onRefresh} />
      ) : (
        <EnrollEmailForm
          status={status}
          editingEmail={editingEmail}
          onRefresh={onRefresh}
        />
      )}
    </div>
  )
}

/** Step 1 (Paper 05): confirm the email that should get replies. */
function EnrollEmailForm({
  status,
  editingEmail,
  onRefresh,
}: {
  status: FeedbackStatus
  editingEmail: boolean
  onRefresh: Refresh
}) {
  const { currentUser } = useCurrentUser()
  const prefilledUserEmail = prefillableEmail(currentUser)
  const actions = useFeedbackSettingsActions()
  const startCall = useFrappePost<{ message: FeedbackStatus }>(
    "setu.api.feedback.start_enrollment"
  )

  const defaultEmail =
    status.pending_email ?? status.verified_email ?? prefilledUserEmail ?? ""

  const form = useAppForm({
    ...enrollEmailFormOptions(defaultEmail),
    onSubmit: async ({ value, formApi }) => {
      const { email } = enrollEmailSchema.parse(value)
      try {
        await startCall.call({ admin_email: email })
      } catch (err) {
        formApi.setErrorMap({
          onSubmit: serverError(frappeErrorMessage(err as FrappeError)),
        })
        return
      }
      // Refresh before leaving the email step, so the card switches straight
      // to code entry instead of flashing the previous status.
      await onRefresh().catch(() => undefined)
      actions.codeSent()
      toast.success(`Verification code sent to ${email}`)
    },
  })

  const submitting = useStore(form.store, (state) => state.isSubmitting)
  const error = useStore(form.store, formErrorMessage)
  const emailIsPrefilled = useStore(
    form.store,
    (state) =>
      Boolean(prefilledUserEmail) &&
      state.values.email === prefilledUserEmail &&
      !state.isTouched &&
      !status.pending_email &&
      !status.verified_email
  )

  // Changing email from the Connected card starts a new enrollment, which
  // revokes the active connection until the new email is verified.
  const changingConnectedEmail =
    editingEmail && status.connected && !status.site_binding_mismatch
  const connectTitle = status.site_binding_mismatch
    ? "Reconnect to Unoplat Support"
    : changingConnectedEmail
      ? "Change email for replies"
      : "Connect to Unoplat Support"

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void submitOnce(form)
      }}
      className="grid gap-4 rounded-xl border p-4"
    >
      <div className="grid gap-1">
        <span className="font-medium">{connectTitle}</span>
        <p className="text-sm text-muted-foreground">
          Step 1 of 2 · Confirm the email that should get replies
        </p>
      </div>

      <form.Field name="email">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="feedback-admin-email">
              Admin email for replies
            </FieldLabel>
            <InputGroup className="max-w-md">
              <InputGroupAddon>
                <MailIcon className="size-4" />
              </InputGroupAddon>
              <InputGroupInput
                id="feedback-admin-email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                disabled={submitting}
              />
            </InputGroup>
            <FieldDescription>
              We’ll send a 6-digit code to verify this site. Unoplat Support
              will send replies to feedback from your team to this address.
            </FieldDescription>
            <FieldDescription>
              {emailIsPrefilled
                ? "Pre-filled from your Envision account. "
                : ""}
              Use your own work email or your IT team’s — not your company’s
              customer support inbox.
            </FieldDescription>
          </Field>
        )}
      </form.Field>

      {changingConnectedEmail ? (
        <p className="text-sm text-muted-foreground">
          Sending a new code pauses feedback submission until the new email is
          verified.
        </p>
      ) : null}

      {error ? <FieldError>{error}</FieldError> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={submitting}>
          <SendIcon className="size-3.5" />
          {submitting ? "Sending code…" : "Send verification code"}
        </Button>
        {changingConnectedEmail ? (
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={actions.emailEditCancelled}
          >
            Cancel
          </Button>
        ) : editingEmail && status.status === "Pending" ? (
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={actions.emailEditCancelled}
          >
            Back to code entry
          </Button>
        ) : null}
      </div>
    </form>
  )
}

const RESEND_COOLDOWN_SECONDS = RESEND_COOLDOWN_MS / 1000

/**
 * `Date.now()`, re-read once a second until `until` (epoch ms) has passed.
 * The cooldown itself is stored as an instant, so remounting (switching
 * Settings tabs) reads a fresh clock and the countdown stays right; nothing
 * ticks once it is over.
 */
function useNow(until: number): number {
  const [now, setNow] = React.useState(Date.now)
  const active = until > now
  React.useEffect(() => {
    if (!active) return
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [active])
  return now
}

/** Step 2 (Paper 06): enter the 6-digit code sent to the pending email. */
function VerifyCodeForm({
  status,
  onRefresh,
}: {
  status: FeedbackStatus
  onRefresh: Refresh
}) {
  const actions = useFeedbackSettingsActions()
  const resendAvailableAt = useFeedbackResendAvailableAt()
  const now = useNow(resendAvailableAt)
  const secondsLeft = Math.min(
    RESEND_COOLDOWN_SECONDS,
    Math.max(0, Math.ceil((resendAvailableAt - now) / 1000))
  )

  const startCall = useFrappePost<{ message: FeedbackStatus }>(
    "setu.api.feedback.start_enrollment"
  )
  const completeCall = useFrappePost<{ message: FeedbackStatus }>(
    "setu.api.feedback.complete_enrollment"
  )

  const form = useAppForm({
    ...verifyCodeFormOptions,
    onSubmit: async ({ value, formApi }) => {
      const { code } = verifyCodeSchema.parse(value)
      try {
        await completeCall.call({ code })
      } catch (err) {
        formApi.setErrorMap({
          onSubmit: serverError(frappeErrorMessage(err as FrappeError)),
        })
        return
      }
      await onRefresh().catch(() => undefined)
      actions.enrollmentFinished()
      toast.success("Feedback is connected to Unoplat Support.")
    },
  })

  const submitting = useStore(form.store, (state) => state.isSubmitting)
  const error = useStore(form.store, formErrorMessage)
  const busy = submitting || startCall.loading

  async function handleResendCode() {
    const pendingEmail = status.pending_email
    if (!pendingEmail) return
    form.setErrorMap({ onSubmit: undefined })
    try {
      await startCall.call({ admin_email: pendingEmail })
    } catch (err) {
      form.setErrorMap({
        onSubmit: serverError(frappeErrorMessage(err as FrappeError)),
      })
      return
    }
    actions.codeSent()
    form.reset()
    await onRefresh().catch(() => undefined)
    toast.success(`New code sent to ${pendingEmail}`)
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void submitOnce(form)
      }}
      className="grid gap-4 rounded-xl border p-4"
    >
      <div className="grid gap-1">
        <div className="flex items-center gap-2">
          <MailIcon className="size-4 text-muted-foreground" />
          <span className="font-medium">Check your email</span>
          <Badge variant="outline">Pending</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Step 2 of 2 · We sent a 6-digit code to{" "}
          <span className="font-medium text-foreground">
            {status.pending_email}
          </span>
          . It expires in 15 minutes.
        </p>
      </div>

      <form.Field name="code">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="feedback-verification-code">
              6-digit code
            </FieldLabel>
            {/* Inputs inherit font (Tailwind preflight): monospace code digits. */}
            <div className="max-w-48 font-mono tracking-widest">
              <Input
                id="feedback-verification-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="123456"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                disabled={busy}
              />
            </div>
            <FieldDescription>
              Didn’t get it? Check spam, or resend below.
            </FieldDescription>
          </Field>
        )}
      </form.Field>

      {error ? <FieldError>{error}</FieldError> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>
          {submitting ? "Verifying…" : "Verify & connect"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || secondsLeft > 0}
          onClick={() => void handleResendCode()}
        >
          {startCall.loading
            ? "Sending…"
            : secondsLeft > 0
              ? `Resend in ${secondsLeft}s`
              : "Resend code"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={actions.emailEditStarted}
        >
          Use a different email
        </Button>
      </div>
    </form>
  )
}

/** Connected (Paper 07): the active connection, with Change email / Disconnect. */
function ConnectedCard({
  status,
  onRefresh,
}: {
  status: FeedbackStatus
  onRefresh: Refresh
}) {
  const actions = useFeedbackSettingsActions()
  const disconnectCall = useFrappePost<{ message: FeedbackStatus }>(
    "setu.api.feedback.disconnect"
  )
  const [confirmingDisconnect, setConfirmingDisconnect] = React.useState(false)
  const [disconnectError, setDisconnectError] = React.useState<string | null>(
    null
  )

  async function handleDisconnect() {
    setDisconnectError(null)
    try {
      await disconnectCall.call({})
    } catch (err) {
      setDisconnectError(frappeErrorMessage(err as FrappeError))
      return
    }
    setConfirmingDisconnect(false)
    actions.enrollmentFinished()
    await onRefresh().catch(() => undefined)
    toast.success("Feedback disconnected.")
  }

  return (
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
          disabled={disconnectCall.loading}
          onClick={() => {
            setDisconnectError(null)
            setConfirmingDisconnect(true)
          }}
        >
          <UnplugIcon className="size-3.5" />
          Disconnect
        </Button>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">
            Admin email for replies
          </dt>
          <dd className="font-medium">{status.verified_email ?? "—"}</dd>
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
        <div>
          <dt className="text-xs text-muted-foreground">Available to</dt>
          <dd>Everyone signed in to this site</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <p className="max-w-prose text-xs text-muted-foreground">
          Your team can send feedback from{" "}
          <span className="font-medium text-foreground">Submit feedback</span>{" "}
          in the sidebar or the Search palette. Replies go to{" "}
          <span className="font-medium text-foreground">
            {status.verified_email}
          </span>
          .
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={disconnectCall.loading}
          onClick={actions.emailEditStarted}
        >
          Change email
        </Button>
      </div>

      <AlertDialog
        open={confirmingDisconnect}
        onOpenChange={(next) => {
          if (disconnectCall.loading) return
          setDisconnectError(null)
          setConfirmingDisconnect(next)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect feedback?</AlertDialogTitle>
            <AlertDialogDescription>
              This turns off feedback for this site and hides Submit feedback
              from Envision users until an administrator connects again.
              Existing tickets in Unoplat Support are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {disconnectError ? <FieldError>{disconnectError}</FieldError> : null}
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
