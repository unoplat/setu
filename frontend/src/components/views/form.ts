import { formOptions } from "@tanstack/react-form"
import { z } from "zod"

export { submitOnce, useAppForm } from "@/lib/form"

/**
 * A Custom View's name, as the Save view popover (Paper: CV 02) and the
 * Rename view dialog (CV 06) both take it. The filters are never edited here:
 * they are whatever the Board shows.
 */

export const viewNameSchema = z.object({
  view_name: z
    .string()
    .trim()
    .min(1, "Give the view a name.")
    .max(140, "Keep the name under 140 characters."),
})

export type ViewNameValues = z.input<typeof viewNameSchema>

export const viewNameFormOptions = formOptions({
  defaultValues: { view_name: "" } as ViewNameValues,
  validators: { onSubmit: viewNameSchema },
})

/**
 * The message to show under the name: a server refusal written into the
 * form's `onSubmit` error map (`setErrorMap({ onSubmit: { form, fields: {} } })`),
 * else the schema's own message for the field. TanStack Form clears both as
 * soon as an edit validates clean.
 */
export function viewNameError(state: {
  errorMap: { onSubmit?: unknown }
  fieldMeta: { view_name?: { errors: unknown[] } }
}): string | null {
  const formError = state.errorMap.onSubmit
  if (typeof formError === "string") return formError
  for (const item of state.fieldMeta.view_name?.errors ?? []) {
    if (typeof item === "string") return item
    if (item && typeof item === "object" && "message" in item) {
      return String(item.message)
    }
  }
  return null
}
