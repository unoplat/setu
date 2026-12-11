import { formOptions } from "@tanstack/react-form"

import {
  FEEDBACK_MAX_CHARS,
  countVisibleFeedbackChars,
  hasFeedbackContent,
  type FeedbackType,
} from "@/lib/feedback"

export { submitOnce, useAppForm, withForm } from "@/lib/form"

export interface FeedbackFormValues {
  /** The rich text editor's HTML, or "" when nothing was written. */
  message: string
  feedback_type: FeedbackType
}

/**
 * The `onSubmit` validator also clears a server refusal written into the
 * form's `onSubmit` error map, so "Retry" works without editing the draft.
 */
export const feedbackFormOptions = formOptions({
  defaultValues: {
    message: "",
    feedback_type: "Idea",
  } as FeedbackFormValues,
  validators: {
    onSubmit: ({ value }: { value: FeedbackFormValues }) => {
      if (!hasFeedbackContent(value.message)) {
        return "Write your feedback first."
      }
      if (countVisibleFeedbackChars(value.message) > FEEDBACK_MAX_CHARS) {
        return `Keep feedback under ${FEEDBACK_MAX_CHARS.toLocaleString()} characters.`
      }
      return undefined
    },
  },
})

/** The form-level error to show under the draft, if any. */
export function feedbackFormError(errorMap: {
  onSubmit?: unknown
}): string | null {
  return typeof errorMap.onSubmit === "string" ? errorMap.onSubmit : null
}
