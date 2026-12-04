import * as React from "react"
import { useStore } from "@tanstack/react-form"
import { Link } from "@tanstack/react-router"
import type { FrappeError } from "frappe-react-sdk"
import { MessageSquareTextIcon, SettingsIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import {
  CreateDialogContent,
  PanelCloseButton,
  PanelTitle,
} from "@/components/app-ui/editor-panel"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog"
import { bindingKey, getBinding, useCommand, useScope } from "@/lib/commands"
import {
  newFeedbackSubmissionId,
  useFeedbackStatus,
  type FeedbackSubmitResult,
} from "@/lib/feedback"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappePost } from "@/lib/frappe-query"

import { FeedbackForm } from "./feedback-form"
import { feedbackFormOptions, useAppForm } from "./form"
import {
  closeFeedback,
  clearFeedbackDraft,
  openFeedback,
  useFeedbackDraftKey,
  useFeedbackOpen,
} from "./store"

/** The editor package marks every popup it portals out of the dialog. */
function isEditorPopup(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest("[data-richtext-portal]")
}

function isDefinitiveClientError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false
  const status =
    (err as { httpStatus?: number; status?: number }).httpStatus ??
    (err as { status?: number }).status
  return typeof status === "number" && status >= 400 && status < 500
}

/**
 * Submit Feedback dialog (Paper submit-feedback 03 / 04). Mounted once in the
 * app shell; opened from the sidebar footer row or the Search palette.
 *
 * The draft stays in memory across ordinary closes (Escape / Cancel) and clears
 * only after a confirmed submission or sign-out: both bump the store's
 * `draftKey`, which remounts `FeedbackDraft` (form, editor, submission id)
 * empty. The `Dialog` and its popup stay outside the keyed draft so a close
 * animation is never cut short.
 */
export function FeedbackDialog() {
  const open = useFeedbackOpen()
  const draftKey = useFeedbackDraftKey()
  const [expanded, setExpanded] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const popup = React.useRef<HTMLDivElement>(null)

  // A cleared draft also returns to the compact layout.
  const [layoutDraftKey, setLayoutDraftKey] = React.useState(draftKey)
  if (layoutDraftKey !== draftKey) {
    setLayoutDraftKey(draftKey)
    setExpanded(false)
  }

  const { data: statusResponse } = useFeedbackStatus()
  const status = statusResponse?.message
  const connected = status?.connected ?? false
  const canManage = status?.can_manage ?? false
  const bindingMismatch = status?.site_binding_mismatch ?? false

  function setLayout(next: boolean) {
    if (!popup.current?.querySelector(".ProseMirror:focus")) {
      popup.current?.focus()
    }
    setExpanded(next)
  }
  const expand = () => setLayout(true)
  const collapse = () => setLayout(false)

  // Track whether an editor portal popup was open when Escape was pressed.
  const popupOpenOnEscape = React.useRef(false)
  React.useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      popupOpenOnEscape.current =
        document.querySelector("[data-richtext-portal]") !== null
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [open])

  useScope("feedback", open)
  useCommand(
    "feedback.toggleEditor",
    () => (expanded ? collapse() : expand()),
    { enabled: open && connected && !submitting }
  )
  useCommand("feedback.collapseEditor", collapse, {
    enabled: open && connected && expanded,
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (next) {
          openFeedback()
          return
        }
        if (submitting) {
          details.cancel()
          return
        }
        if (
          (details.reason === "escape-key" && popupOpenOnEscape.current) ||
          (details.reason === "outside-press" &&
            isEditorPopup(details.event.target))
        ) {
          details.cancel()
          return
        }
        if (
          expanded &&
          (details.reason === "escape-key" ||
            details.reason === "outside-press")
        ) {
          details.cancel()
          if (
            details.reason === "escape-key" &&
            bindingKey(getBinding("feedback.collapseEditor")) === "Escape"
          ) {
            collapse()
          }
          return
        }
        setExpanded(false)
        closeFeedback()
      }}
    >
      <CreateDialogContent
        ref={popup}
        expanded={connected && expanded}
        className={connected && expanded ? undefined : "p-7"}
      >
        {connected ? (
          <FeedbackDraft
            key={draftKey}
            expanded={expanded}
            onExpand={expand}
            onCollapse={collapse}
            onSubmittingChange={setSubmitting}
          />
        ) : (
          <div className="grid gap-6">
            <div className="flex items-start justify-between gap-4">
              <DialogHeader className="gap-2">
                <PanelTitle
                  surface="dialog"
                  className="flex items-center gap-2"
                >
                  <MessageSquareTextIcon className="size-5" />
                  Submit feedback
                </PanelTitle>
                <DialogDescription>
                  {bindingMismatch
                    ? "This site looks like a copied or restored environment. Reconnect feedback in Settings so submissions use this site’s own identity."
                    : canManage
                      ? "Connect this site to Unoplat Support once so everyone in Envision can send feedback directly from the app."
                      : "Feedback isn’t connected on this site yet. Ask your administrator to connect it in Settings → Feedback."}
                </DialogDescription>
              </DialogHeader>
              <DialogClose render={<PanelCloseButton />}>
                <XIcon />
                <span className="sr-only">Close</span>
              </DialogClose>
            </div>
            <DialogFooter className="gap-2.5">
              <DialogClose render={<Button variant="outline" size="lg" />}>
                Close
              </DialogClose>
              {canManage ? (
                <Button
                  size="lg"
                  render={
                    <Link
                      to="/settings"
                      search={{ tab: "feedback" }}
                      onClick={() => closeFeedback()}
                    />
                  }
                >
                  <SettingsIcon className="size-4" />
                  Open Feedback settings
                </Button>
              ) : null}
            </DialogFooter>
          </div>
        )}
      </CreateDialogContent>
    </Dialog>
  )
}

/**
 * One feedback draft: its form, its editor and the idempotency key it is
 * submitted under. Keyed on the store's `draftKey`, so clearing the draft is a
 * remount rather than a hand-written reset of each piece.
 */
function FeedbackDraft({
  expanded,
  onExpand,
  onCollapse,
  onSubmittingChange,
}: {
  expanded: boolean
  onExpand: () => void
  onCollapse: () => void
  onSubmittingChange: (submitting: boolean) => void
}) {
  // Lazy initial state: one id per draft, kept across re-renders.
  const [initialSubmissionId] = React.useState(newFeedbackSubmissionId)
  const submissionIdRef = React.useRef(initialSubmissionId)
  const rotateOnEditRef = React.useRef(false)

  const { call } = useFrappePost<{
    message: FeedbackSubmitResult
  }>("setu.api.feedback.submit")

  const form = useAppForm({
    ...feedbackFormOptions,
    onSubmit: async ({ value, formApi }) => {
      try {
        const response = await call({
          message: value.message,
          feedback_type: value.feedback_type,
          submission_id: submissionIdRef.current,
        })
        const ticket = response?.message?.ticket
        if (!ticket) {
          formApi.setErrorMap({
            onSubmit: "Could not confirm your ticket number. Please try again.",
          })
          return
        }
        toast.success(`Feedback sent · Ticket #${ticket}`)
        closeFeedback()
        clearFeedbackDraft()
      } catch (err) {
        if (isDefinitiveClientError(err)) {
          rotateOnEditRef.current = true
        }
        formApi.setErrorMap({
          onSubmit: frappeErrorMessage(err as FrappeError),
        })
      }
    },
  })

  const submitting = useStore(form.store, (state) => state.isSubmitting)
  React.useEffect(() => {
    onSubmittingChange(submitting)
  }, [onSubmittingChange, submitting])
  // A confirmed submission remounts this draft mid-submit: hand the dialog
  // back an idle state so it can be closed and reopened.
  React.useEffect(() => () => onSubmittingChange(false), [onSubmittingChange])

  function handleDraftEdited() {
    if (rotateOnEditRef.current) {
      submissionIdRef.current = newFeedbackSubmissionId()
      rotateOnEditRef.current = false
    }
  }

  return (
    <FeedbackForm
      form={form}
      expanded={expanded}
      onExpand={onExpand}
      onCollapse={onCollapse}
      onDraftEdited={handleDraftEdited}
    />
  )
}
