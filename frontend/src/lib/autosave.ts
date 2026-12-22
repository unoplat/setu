import * as React from "react"
import { useStore } from "@tanstack/react-form"
import { useBlocker } from "@tanstack/react-router"
import type { FrappeError } from "frappe-react-sdk"
import { toast } from "sonner"

import { useAppForm } from "@/lib/form"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"

/**
 * Autosave for a record page (Paper: 06d, 07d, 09): no Save button, every
 * edit is sent on its own and the page says "Saved".
 *
 * TanStack Form supplies the pieces its Listeners guide describes for this:
 * field `listeners` trigger a save on change (debounced for typing) and on
 * blur, and `form.handleSubmit()` runs the validators first, so an invalid
 * edit is never sent.
 * https://tanstack.com/form/latest/docs/framework/react/guides/listeners
 *
 * What the form does not do is kept here: one save at a time with later
 * edits folded into the next one, what "saved" currently means (`base`), and
 * holding a navigation until the last edit has landed.
 *
 * `manual` fields (the description) are left out of autosave: they are sent
 * only by `saveAll` (the description's Save button), and `discard` puts back
 * the saved value. Saving a description stores its new images and deletes
 * the ones it dropped, so it waits until the writer says it is done.
 */

export type AutosaveStatus =
  | "idle"
  | "saving"
  | "saved"
  | "invalid"
  | "error"
  | "conflict"

/** How a field changed here and elsewhere at once is settled. */
export type ConflictChoice = "mine" | "theirs"

/** Form values here are strings and lists of strings. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => sameValue(item, b[i]))
  }
  return a === b
}

/** The fields whose value is not what the server has. */
export function pendingFields<T extends object>(
  values: T,
  base: T
): (keyof T)[] {
  return (Object.keys(base) as (keyof T)[]).filter(
    (field) => !sameValue(values[field], base[field])
  )
}

/**
 * What the form should take from the server's copy (`saved`): each field the
 * user has not touched since, where the server kept something else (Frappe
 * cleans HTML, de-duplicates tags, someone edited it in Desk). "Not touched
 * since" is still what was sent for a sent field, and still the old `base`
 * for the rest. A field edited meanwhile keeps the user's value and stays
 * pending.
 */
export function adoptable<T extends object>(input: {
  values: T
  base: T
  sent?: Partial<T>
  saved: T
}): Partial<T> {
  const { values, base, sent, saved } = input
  const result: Partial<T> = {}
  for (const field of Object.keys(saved) as (keyof T)[]) {
    const reference = sent && field in sent ? sent[field] : base[field]
    if (
      sameValue(values[field], reference) &&
      !sameValue(values[field], saved[field])
    ) {
      result[field] = saved[field]
    }
  }
  return result
}

/**
 * The fields changed here and elsewhere at once: the user has an edit pending
 * (`values` is not `base`), and the server's copy (`saved`) has moved on from
 * `base` to something else again. Saving the edit would quietly undo the
 * other change, so it waits for the user to pick one.
 */
export function conflicting<T extends object>(input: {
  values: T
  base: T
  saved: T
}): (keyof T)[] {
  const { values, base, saved } = input
  return (Object.keys(saved) as (keyof T)[]).filter(
    (field) =>
      !sameValue(values[field], base[field]) &&
      !sameValue(saved[field], base[field]) &&
      !sameValue(values[field], saved[field])
  )
}

function hasUnsavedImage(value: unknown): boolean {
  return typeof value === "string" && /<img\b[^>]*\bsrc=["']data:/i.test(value)
}

/**
 * The fields a refused save is about. Validation errors only: a network or
 * server failure (no HTTP response, 5xx) returns null, since nothing is wrong
 * with the values and Retry may work. One field sent: that field. Otherwise
 * the exception names it where it can (`InvalidDates`: the dates), and
 * failing that every field sent is marked.
 */
export function refusedFields<T extends object>(
  error: unknown,
  sent: Partial<T>
): (keyof T)[] | null {
  const status = (error as { httpStatus?: number } | null)?.httpStatus
  if (status === undefined || status === 0 || status >= 500) return null
  const fields = Object.keys(sent) as (keyof T)[]
  if (fields.length <= 1) return fields
  if (frappeExceptionType(error) === "InvalidDates") {
    const dates = fields.filter((field) => /date/.test(String(field)))
    if (dates.length > 0) return dates
  }
  return fields
}

/**
 * An `onRefused` that says it once, naming the field and what happened to
 * it: "Status not changed: 3 subtasks are still open…". `labels` names the
 * fields as the page does; `typed` are the ones that keep the user's text.
 */
export function toastRefusal<T extends object>(
  labels: Partial<Record<keyof T, string>>,
  typed: (keyof T)[] = []
) {
  return (fields: (keyof T)[], message: string) => {
    // A typed field keeps the text with the error right under it, where the
    // user is looking: a toast would only say it again.
    const pickers = fields.filter((field) => !typed.includes(field))
    if (pickers.length === 0) return
    const names = pickers.map((field) => labels[field] ?? String(field))
    const what = names.length === 1 ? names[0] : names.join(", ")
    toast.error(`${what} not changed`, { description: message })
  }
}

/** How long typing pauses before it is saved. */
const TYPING_DEBOUNCE_MS = 800

const ADOPT = {
  dontUpdateMeta: true,
  dontRunListeners: true,
  dontValidate: true,
} as const

function unchanged<T>(values: T): T {
  return values
}

export function useAutosaveForm<T extends object>({
  saved,
  prepare = unchanged,
  save,
  manual = [],
  typed = [],
  onRefused,
}: {
  /** The record as the server has it, in the form's shape. */
  saved: T
  /** Values as they are sent and compared, e.g. the title trimmed. */
  prepare?: (values: T) => T
  /**
   * Send the changed fields and return the record the server kept. Throws
   * when the save fails.
   */
  save: (changes: Partial<T>) => Promise<T>
  /** Fields saved only by `saveAll`, never on their own. */
  manual?: (keyof T)[]
  /**
   * Fields typed into (the title, the description). A refused typed field
   * keeps the user's text with the error under it; every other field (a
   * picker) goes back to its saved value, so the page never shows a value
   * the server did not keep.
   */
  typed?: (keyof T)[]
  /** Called once per refusal, e.g. to toast it. */
  onRefused?: (fields: (keyof T)[], message: string) => void
}) {
  // `base` is what the server has. The ref is for the code that runs between
  // renders (a save finishing, the leave guard).
  const [base, setBase] = React.useState(saved)
  const baseRef = React.useRef(saved)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [savedAt, setSavedAt] = React.useState<number | null>(null)
  const [running, setRunning] = React.useState(false)
  // Fields in conflict are left out of every save until they are settled.
  const [conflicts, setConflicts] = React.useState<(keyof T)[]>([])
  const conflictsRef = React.useRef<(keyof T)[]>([])
  // Why the server refused each field, while the user's value is the one it
  // refused (`refused`). A refused value is left out of every save until the
  // user changes it, so it cannot sink the next edit to another field.
  const [fieldErrors, setFieldErrors] = React.useState<
    Partial<Record<keyof T, string>>
  >({})
  const refused = React.useRef<Partial<T>>({})
  const fieldErrorsRef = React.useRef<Partial<Record<keyof T, string>>>({})

  function moveFieldErrors(next: Partial<Record<keyof T, string>>) {
    fieldErrorsRef.current = next
    setFieldErrors(next)
  }
  // How many times each field's value was replaced from outside (a change
  // made elsewhere, or "theirs" picked), for a control that keeps its own
  // copy of the value, like the description's editor.
  const [replaced, setReplaced] = React.useState<
    Partial<Record<keyof T, number>>
  >({})
  // The fields of the save in flight: its result is the user's own edit
  // coming back, not a change made elsewhere.
  const sending = React.useRef<Partial<T> | null>(null)

  const latest = React.useRef({ prepare, save, manual, typed, onRefused })
  React.useEffect(() => {
    latest.current = { prepare, save, manual, typed, onRefused }
  })
  // Set while a save run should send the `manual` fields too.
  const includeManual = React.useRef(false)

  function moveBase(next: T) {
    baseRef.current = next
    setBase(next)
  }

  function moveConflicts(next: (keyof T)[]) {
    conflictsRef.current = next
    setConflicts(next)
  }

  /** Forget why `fields` were refused: they changed, or the server has them. */
  function clearFieldErrors(fields: (keyof T)[]) {
    const present = fields.filter(
      (field) => field in refused.current || field in fieldErrorsRef.current
    )
    if (present.length === 0) return
    const held = { ...refused.current }
    const errors = { ...fieldErrorsRef.current }
    for (const field of present) {
      delete held[field]
      delete errors[field]
    }
    refused.current = held
    moveFieldErrors(errors)
  }

  function markReplaced(fields: (keyof T)[]) {
    if (fields.length === 0) return
    setReplaced((current) => {
      const next = { ...current }
      for (const field of fields) next[field] = (next[field] ?? 0) + 1
      return next
    })
  }

  const form = useAppForm({
    defaultValues: base,
    onSubmit: async ({ value, formApi }) => {
      const { prepare, save } = latest.current
      const sentFrom = baseRef.current
      const prepared = prepare(value)
      // A field changed since it was refused gets its chance again, and so
      // does every held one when the user presses Save themselves.
      clearFieldErrors(
        (Object.keys(refused.current) as (keyof T)[]).filter(
          (field) =>
            includeManual.current ||
            !sameValue(prepared[field], refused.current[field])
        )
      )
      const fields = pendingFields(prepared, sentFrom).filter(
        (field) =>
          !conflictsRef.current.includes(field) &&
          !(field in refused.current) &&
          (includeManual.current || !latest.current.manual.includes(field))
      )
      if (fields.length === 0) {
        setFailure(null)
        return
      }
      // The user changed these since: their old refusal no longer applies.
      clearFieldErrors(fields)
      const sent = Object.fromEntries(
        fields.map((field) => [field, prepared[field]])
      ) as Partial<T>
      sending.current = sent
      try {
        const next = await save(sent)
        const adopt = adoptable({
          values: prepare(formApi.state.values),
          base: sentFrom,
          sent,
          saved: next,
        })
        for (const [field, fieldValue] of Object.entries(adopt)) {
          formApi.setFieldValue(field as never, fieldValue as never, ADOPT)
        }
        // A new image is sent in the text as a data: address and comes back
        // as the File the save stored it in; a tags/parent save can also turn
        // private images public, or clone a pasted private image to a new fid.
        // A control that keeps its own copy (the description's editor) must
        // take the updated address.
        markReplaced(
          (Object.keys(adopt) as (keyof T)[]).filter((field) => {
            if (!(field in sent)) return true
            const outgoing = sent[field]
            if (hasUnsavedImage(outgoing)) return true
            return (
              typeof outgoing === "string" &&
              outgoing.includes("/private/files/") &&
              adopt[field] !== outgoing
            )
          })
        )
        moveBase(next)
        setFailure(null)
        setSavedAt(Date.now())
      } catch (error) {
        const message = frappeErrorMessage(error as FrappeError)
        const refusedByServer = refusedFields(error, sent)
        if (refusedByServer === null) {
          // Nothing wrong with the values: the header offers Retry.
          setFailure(message)
        } else {
          setFailure(null)
          // A rejection only applies to the submitted values. Leave newer edits
          // for the queued save, without reverting them or showing stale errors.
          const current = latest.current.prepare(formApi.state.values)
          const fields = refusedByServer.filter((field) =>
            sameValue(current[field], sent[field])
          )
          if (fields.length === 0) return
          const pickers = fields.filter(
            (field) => !latest.current.typed.includes(field)
          )
          // A refused picker goes back to what the server has; a typed field
          // keeps the text and is held back until it is changed.
          for (const field of pickers) {
            formApi.setFieldValue(
              field as never,
              baseRef.current[field] as never,
              ADOPT
            )
          }
          markReplaced(pickers)
          const held = fields.filter((field) => !pickers.includes(field))
          refused.current = {
            ...refused.current,
            ...Object.fromEntries(held.map((field) => [field, sent[field]])),
          }
          moveFieldErrors({
            ...fieldErrorsRef.current,
            ...Object.fromEntries(fields.map((field) => [field, message])),
          })
          // Nothing landed, so the header no longer says "Saved".
          setSavedAt(null)
          latest.current.onRefused?.(fields, message)
        }
      } finally {
        sending.current = null
      }
    },
  })

  // The record changed underneath (revalidated after an edit in Desk, on the
  // Board or in another tab): take the new values wherever the user has no
  // edit pending, and hold back the edits the change collides with.
  React.useEffect(() => {
    const current = baseRef.current
    if (pendingFields(saved, current).length === 0) return
    const values = latest.current.prepare(form.state.values)
    const adopt = adoptable({ values, base: current, saved })
    for (const [field, fieldValue] of Object.entries(adopt)) {
      form.setFieldValue(field as never, fieldValue as never, ADOPT)
    }
    const inFlight = sending.current ?? {}
    // A refused value the server now has anyway needs no error.
    clearFieldErrors(
      (Object.keys(refused.current) as (keyof T)[]).filter((field) =>
        sameValue(saved[field], refused.current[field])
      )
    )
    const collided = conflicting({ values, base: current, saved }).filter(
      (field) => !(field in inFlight) && !conflictsRef.current.includes(field)
    )
    if (collided.length > 0) {
      moveConflicts([...conflictsRef.current, ...collided])
    }
    markReplaced(Object.keys(adopt) as (keyof T)[])
    baseRef.current = saved
    setBase(saved)
  }, [saved, form])

  // One save at a time. `handleSubmit` never refuses a second call, so an
  // edit made while a save is in flight asks for one more pass instead, which
  // sends whatever is still different by then.
  const queue = React.useRef<{ promise: Promise<void> | null; again: boolean }>(
    { promise: null, again: false }
  )
  const flush = React.useCallback((): Promise<void> => {
    const state = queue.current
    if (state.promise) {
      state.again = true
      return state.promise
    }
    setRunning(true)
    state.promise = (async () => {
      try {
        do {
          state.again = false
          await form.handleSubmit()
        } while (state.again)
      } finally {
        state.promise = null
        includeManual.current = false
        setRunning(false)
      }
    })()
    return state.promise
  }, [form])

  /** Save every edit, the `manual` fields included. */
  const saveAll = React.useCallback((): Promise<void> => {
    includeManual.current = true
    return flush()
  }, [flush])

  /** Put back the saved value of the `manual` fields. */
  const discard = React.useCallback(() => {
    const fields = latest.current.manual
    for (const field of fields) {
      form.setFieldValue(field as never, baseRef.current[field] as never, ADOPT)
    }
    markReplaced(fields)
    clearFieldErrors(fields)
    // Nothing of the user's is left to collide with a change made elsewhere.
    moveConflicts(
      conflictsRef.current.filter((field) => !fields.includes(field))
    )
  }, [form])

  const pendingNow = React.useCallback(
    () =>
      pendingFields(latest.current.prepare(form.state.values), baseRef.current)
        .length > 0,
    [form]
  )

  // A refused value still in the form is pending, but its error is shown
  // under its field, not as the save's state. (`fieldErrors` is state, so a
  // refusal re-renders and this re-reads the ref.)
  const pending = useStore(
    form.store,
    (state) =>
      pendingFields(prepare(state.values as T), base).filter(
        (field) =>
          !manual.includes(field) &&
          !(
            field in refused.current &&
            sameValue(prepare(state.values as T)[field], refused.current[field])
          )
      ).length > 0
  )
  const manualPending = useStore(
    form.store,
    (state) =>
      pendingFields(prepare(state.values as T), base).filter((field) =>
        manual.includes(field)
      ).length > 0
  )
  // A refused typed value is still on the page, waiting for the user.
  const held = useStore(form.store, (state) =>
    (Object.keys(refused.current) as (keyof T)[]).some((field) =>
      sameValue(prepare(state.values as T)[field], refused.current[field])
    )
  )
  const valid = useStore(form.store, (state) => state.isValid)

  /**
   * Settle the fields in conflict (all of them, or `fields`): "theirs" takes
   * the server's copy, "mine" saves the edit over it.
   */
  const resolveConflicts = React.useCallback(
    (choice: ConflictChoice, fields?: (keyof T)[]) => {
      const settled = conflictsRef.current.filter(
        (field) => !fields || fields.includes(field)
      )
      if (settled.length === 0) return
      if (choice === "theirs") {
        for (const field of settled) {
          form.setFieldValue(
            field as never,
            baseRef.current[field] as never,
            ADOPT
          )
        }
        markReplaced(settled)
      }
      moveConflicts(
        conflictsRef.current.filter((field) => !settled.includes(field))
      )
      if (choice === "mine") {
        void (settled.some((field) => latest.current.manual.includes(field))
          ? saveAll()
          : flush())
      }
    },
    [form, flush, saveAll]
  )

  const status: AutosaveStatus = running
    ? "saving"
    : conflicts.length > 0
      ? "conflict"
      : held && !pending
        ? // "Not saved yet. Fix the marked field."
          "invalid"
        : !pending
          ? savedAt === null
            ? "idle"
            : "saved"
          : !valid
            ? "invalid"
            : failure !== null
              ? "error"
              : // Typed, and the debounce has not fired yet.
                "saving"

  // Leaving waits for the last edit to land, and only asks when it could not
  // be saved. https://tanstack.com/router/latest/docs/framework/react/guide/navigation-blocking
  const blocker = useBlocker({
    shouldBlockFn: async () => {
      if (!pendingNow() && !queue.current.promise) return false
      await flush()
      return pendingNow()
    },
    enableBeforeUnload: () => pendingNow() || queue.current.promise !== null,
    withResolver: true,
  })

  // Field `listeners`: a picker saves as soon as it changes; typing saves
  // after a pause and when the field is left.
  const listeners = React.useMemo(() => {
    const trigger = () => void flush()
    return {
      picked: { onChange: trigger },
      typed: {
        onChange: trigger,
        onChangeDebounceMs: TYPING_DEBOUNCE_MS,
        onBlur: trigger,
      },
    }
  }, [flush])

  return {
    form,
    status,
    /** Fields edited here while someone changed them elsewhere; not saved. */
    conflicts,
    resolveConflicts,
    /** Per field, a count that moves each time its value is replaced from outside. */
    replaced,
    /** Why the last save failed, while its edits are still unsaved. */
    error: status === "error" ? failure : null,
    /** Per field, why the server refused its last value; shown under it. */
    fieldErrors,
    savedAt,
    /** Save now, without waiting for the debounce; resolves when idle. */
    flush,
    /** Save every edit, the `manual` fields included. */
    saveAll,
    /** Put back the saved value of the `manual` fields. */
    discard,
    /** A `manual` field has an edit that is not saved. */
    manualPending,
    /** Whether any field still differs from the last saved version right now. */
    pendingNow,
    /** Why the last save failed. */
    failure,
    listeners,
    /** Set while a navigation is held because the edits could not be saved. */
    leaving:
      blocker.status === "blocked"
        ? {
            stay: () => blocker.reset(),
            discard: () => blocker.proceed(),
            retry: async () => {
              await saveAll()
              if (!pendingNow()) blocker.proceed()
            },
          }
        : null,
  }
}

export type AutosaveListeners = ReturnType<typeof useAutosaveForm>["listeners"]

/**
 * Why a typed field's edit is still held back, for the leave dialog's
 * reason. Refused pickers went back to their saved value, so they hold
 * nothing back and are left out.
 */
export function refusedReason<T extends object>(
  fieldErrors: Partial<Record<keyof T, string>>,
  typed: (keyof T)[]
): string | null {
  return typed.map((field) => fieldErrors[field]).find(Boolean) ?? null
}
