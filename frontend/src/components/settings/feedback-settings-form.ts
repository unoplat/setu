import { formOptions } from "@tanstack/react-form"
import { z } from "zod"

export { submitOnce, useAppForm } from "@/lib/form"

/**
 * The two forms of Settings → Feedback (Paper: submit-feedback 05–07):
 * step 1 sends a verification code to the admin's email, step 2 enters it.
 * Each validates with its schema on submit; a server refusal is written into
 * the form's `onSubmit` error map, which TanStack Form clears on the next edit.
 */

export const enrollEmailSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter the email that should get replies.")
    .pipe(z.email("Enter a valid email address.")),
})

export type EnrollEmailValues = z.input<typeof enrollEmailSchema>

export function enrollEmailFormOptions(email: string) {
  return formOptions({
    defaultValues: { email } as EnrollEmailValues,
    validators: { onSubmit: enrollEmailSchema },
  })
}

export const verifyCodeSchema = z.object({
  code: z
    .string()
    .transform((value) => value.replace(/\s+/g, ""))
    .pipe(
      z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your email.")
    ),
})

export type VerifyCodeValues = z.input<typeof verifyCodeSchema>

export const verifyCodeFormOptions = formOptions({
  defaultValues: { code: "" } as VerifyCodeValues,
  validators: { onSubmit: verifyCodeSchema },
})

/**
 * The message to show under a form: a server refusal written into the form's
 * `onSubmit` error map, else the schema's first message for any field.
 */
export function formErrorMessage(state: {
  errorMap: { onSubmit?: unknown }
  fieldMeta: Record<string, { errors: unknown[] } | undefined>
}): string | null {
  const formError = state.errorMap.onSubmit
  if (typeof formError === "string") return formError
  for (const meta of Object.values(state.fieldMeta)) {
    for (const item of meta?.errors ?? []) {
      if (typeof item === "string") return item
      if (item && typeof item === "object" && "message" in item) {
        return String(item.message)
      }
    }
  }
  return null
}

/**
 * A server refusal in the shape a schema-validated form's `onSubmit` error map
 * accepts: a form-level message, with no field errors.
 */
export function serverError(message: string) {
  return { form: message, fields: {} }
}
