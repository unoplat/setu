import { formOptions } from "@tanstack/react-form"

import type { FeedbackType } from "@/lib/feedback"

export { submitOnce, useAppForm, withForm } from "@/lib/form"

export interface FeedbackFormValues {
  /** The rich text editor's HTML, or "" when nothing was written. */
  message: string
  feedback_type: FeedbackType
}

export const feedbackFormOptions = formOptions({
  defaultValues: {
    message: "",
    feedback_type: "Idea",
  } as FeedbackFormValues,
})
