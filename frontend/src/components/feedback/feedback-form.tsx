import * as React from "react"
import { useStore } from "@tanstack/react-form"
import { BugIcon, LightbulbIcon, MessageCircleIcon, XIcon } from "lucide-react"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  EditorCollapseButton,
  EditorDoneButton,
  EditorExpandButton,
  PanelCloseButton,
  PanelTitle,
} from "@/components/app-ui/editor-panel"
import { CompactField } from "@/components/app-ui/field-controls"
import { HotkeyText } from "@/components/hotkey-hint"
import { Button } from "@/components/ui/button"
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog"
import { FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Kbd } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCommand } from "@/lib/commands"
import {
  FEEDBACK_MAX_CHARS,
  FEEDBACK_TYPES,
  countVisibleFeedbackChars,
  hasFeedbackContent,
  type FeedbackType,
} from "@/lib/feedback"
import { cn } from "@/lib/utils"

import {
  feedbackFormError,
  feedbackFormOptions,
  submitOnce,
  withForm,
} from "./form"

const DescriptionEditor = React.lazy(
  () => import("@/components/create-project/description-editor")
)

const FEEDBACK_PLACEHOLDER =
  "What works, what doesn’t, what you’d like… Press '/' for commands."

const TYPE_ICONS: Record<FeedbackType, React.ReactNode> = {
  Bug: <BugIcon className="size-3.5" />,
  Idea: <LightbulbIcon className="size-3.5" />,
  Other: <MessageCircleIcon className="size-3.5" />,
}

export const FeedbackForm = withForm({
  ...feedbackFormOptions,
  props: {
    expanded: false,
    onExpand: () => {},
    onCollapse: () => {},
    onDraftEdited: () => {},
  },
  render: function FeedbackFormView({
    form,
    expanded,
    onExpand,
    onCollapse,
    onDraftEdited,
  }) {
    const message = useStore(form.store, (state) => state.values.message)
    const feedbackType = useStore(
      form.store,
      (state) => state.values.feedback_type
    )
    const submitting = useStore(form.store, (state) => state.isSubmitting)
    // A server refusal, written by the dialog into the form's `onSubmit`
    // error map; TanStack Form clears it on the next edit or submit.
    const error = useStore(form.store, (state) =>
      feedbackFormError(state.errorMap)
    )

    const visibleCount = React.useMemo(
      () => countVisibleFeedbackChars(message),
      [message]
    )
    const overLimit = visibleCount > FEEDBACK_MAX_CHARS
    const hasContent = React.useMemo(
      () => hasFeedbackContent(message),
      [message]
    )
    const canSubmit = hasContent && !overLimit && !submitting

    useCommand(
      "feedback.submit",
      () => {
        if (canSubmit) void submitOnce(form)
      },
      { enabled: !expanded && canSubmit }
    )

    return (
      <form
        noValidate
        className={expanded ? "flex min-h-0 flex-1 flex-col" : "grid gap-6"}
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          // Editor toolbar controls render plain <button> elements inside the form.
          const { submitter } = event.nativeEvent as SubmitEvent
          if (submitter?.closest(".envision-rte")) return
          if (!canSubmit) return
          void submitOnce(form)
        }}
      >
        {expanded ? (
          <header className="flex shrink-0 items-center justify-between gap-4 border-b px-8 py-6">
            <div className="flex flex-col gap-1.5">
              <PanelTitle surface="dialog">Your feedback</PanelTitle>
              <DialogDescription>
                Submit feedback · {feedbackType}
              </DialogDescription>
            </div>
            <EditorCollapseButton
              command="feedback.toggleEditor"
              onClick={onCollapse}
            />
          </header>
        ) : (
          <div className="flex items-start justify-between gap-4">
            <DialogHeader className="gap-2">
              <PanelTitle surface="dialog">Submit feedback</PanelTitle>
              <DialogDescription>
                Something not working, or an idea to make Envision better? Let
                us know.
              </DialogDescription>
            </DialogHeader>
            <DialogClose render={<PanelCloseButton />} disabled={submitting}>
              <XIcon />
              <span className="sr-only">Close</span>
            </DialogClose>
          </div>
        )}

        <FieldGroup className={expanded ? "min-h-0 flex-1 gap-0" : "gap-5"}>
          <form.Field name="message">
            {(field) => (
              <CompactField className={expanded ? "min-h-0 flex-1" : undefined}>
                {expanded ? null : (
                  <div className="flex items-center justify-between">
                    <FieldLabel id="feedback-message-label">
                      Your feedback
                    </FieldLabel>
                    <EditorExpandButton
                      command="feedback.toggleEditor"
                      disabled={submitting}
                      onClick={onExpand}
                    />
                  </div>
                )}
                <React.Suspense
                  fallback={
                    expanded ? (
                      <div className="flex min-h-0 flex-1 flex-col gap-4 px-12 py-10">
                        <Skeleton className="h-8 w-1/3" />
                        <Skeleton className="h-5 w-2/3" />
                        <Skeleton className="h-5 w-1/2" />
                      </div>
                    ) : (
                      <Skeleton className="h-28 rounded-xl" />
                    )
                  }
                >
                  <DescriptionEditor
                    value={field.state.value}
                    onChange={(html) => {
                      field.handleChange(html)
                      onDraftEdited()
                    }}
                    onBlur={field.handleBlur}
                    expanded={expanded}
                    label="Your feedback"
                    placeholder={FEEDBACK_PLACEHOLDER}
                    autoFocus
                    publicImagesOnly
                    publicImagesReason="Images in feedback are public so Unoplat support can view them."
                  />
                </React.Suspense>
                {expanded ? null : (
                  <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      Type <Kbd>/</Kbd> for headings, lists, tables &amp; more.
                    </span>
                    <span
                      className={cn(
                        "shrink-0 tabular-nums",
                        overLimit && "font-medium text-destructive"
                      )}
                      aria-live="polite"
                    >
                      {visibleCount.toLocaleString()} /{" "}
                      {FEEDBACK_MAX_CHARS.toLocaleString()}
                    </span>
                  </div>
                )}
              </CompactField>
            )}
          </form.Field>

          <form.Field name="feedback_type">
            {(field) => (
              <CompactField className={expanded ? "hidden" : undefined}>
                <FieldLabel id="feedback-type-label">Category</FieldLabel>
                <ToggleGroup
                  aria-labelledby="feedback-type-label"
                  variant="outline"
                  spacing={2}
                  value={[field.state.value]}
                  onValueChange={(values) => {
                    const next = values[0] as FeedbackType | undefined
                    if (next && FEEDBACK_TYPES.includes(next)) {
                      field.handleChange(next)
                      onDraftEdited()
                    }
                  }}
                  className="w-full"
                >
                  {FEEDBACK_TYPES.map((type) => (
                    <ToggleGroupItem
                      key={type}
                      value={type}
                      disabled={submitting}
                      className="flex-1 gap-1.5"
                    >
                      {TYPE_ICONS[type]}
                      {type}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </CompactField>
            )}
          </form.Field>

          {!expanded ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Sends your message, name, email, site address, and Setu version to
              Unoplat support. Don’t include passwords or sensitive credentials.
            </p>
          ) : null}

          {overLimit && !expanded ? (
            <FieldError>
              Keep feedback under {FEEDBACK_MAX_CHARS.toLocaleString()}{" "}
              characters.
            </FieldError>
          ) : null}

          {error && !expanded ? <FieldError>{error}</FieldError> : null}
        </FieldGroup>

        {expanded ? (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t px-8 py-5">
            <div className="flex flex-col gap-1">
              <span className="text-sm">
                Changes stay in your feedback draft
              </span>
              <span className="text-xs text-muted-foreground">
                <HotkeyText command="feedback.collapseEditor" /> to return to
                the form · Nothing is sent until you select Send feedback
              </span>
            </div>
            <EditorDoneButton onClick={onCollapse} />
          </footer>
        ) : (
          <DialogFooter className="gap-2.5">
            <DialogClose
              render={<Button variant="outline" size="lg" />}
              disabled={submitting}
            >
              Cancel
            </DialogClose>
            <ActionButton type="submit" size="lg" disabled={!canSubmit}>
              {submitting ? "Sending…" : error ? "Retry" : "Send feedback"}
            </ActionButton>
          </DialogFooter>
        )}
      </form>
    )
  },
})
