import { useCallback, useState } from "react"
import type { FrappeError } from "frappe-react-sdk"
import { ClockIcon } from "lucide-react"
import { toast } from "sonner"

import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  isPending,
  useSnoozeInbox,
  type InboxItem,
  type InboxSnooze,
} from "@/lib/inbox"
import { snoozeTimePhrase } from "@/lib/snooze"

/** Long enough to read the time and reach Undo, as for an archived message. */
const TOAST_MS = 8000

/** The list a row is on its way out of: the Inbox, or Snoozed. */
type InboxSide = "active" | "snoozed"

const NONE_LEAVING: ReadonlyMap<string, InboxSide> = new Map()

/**
 * Snoozing, rescheduling and unsnoozing a row, each confirmed with an Undo.
 *
 * A row that changes sides is hidden from the one it leaves at once
 * (`leaving`), before the server answers. Several can be on their way at the
 * same time, and one's refresh must not bring another back for a moment. From
 * the answer on, the cached rows say it themselves (useSnoozeInbox).
 */
export function useSnoozeActions() {
  const { snooze, unsnooze, undo, revalidate } = useSnoozeInbox()
  const [leaving, setLeaving] = useState(NONE_LEAVING)

  const run = useCallback(
    async (
      item: InboxItem,
      from: InboxSide | null,
      act: () => Promise<InboxSnooze>,
      done: (result: InboxSnooze) => string,
      failed: string
    ) => {
      if (from) {
        setLeaving((current) => new Map(current).set(item.name, from))
      }
      try {
        const result = await act()
        const token = result.undo
        toast(done(result), {
          duration: TOAST_MS,
          icon: <ClockIcon className="size-4 text-sidebar-primary" />,
          action: token
            ? {
                label: "Undo",
                onClick: () => {
                  undo(item.name, token).then(
                    (undone) => {
                      if (!undone) {
                        toast("Nothing to undo", {
                          description: "It was read or changed since.",
                        })
                      }
                    },
                    (failure: FrappeError) =>
                      toast.error("The change could not be undone", {
                        description: frappeErrorMessage(failure),
                      })
                  )
                },
              }
            : undefined,
        })
      } catch (failure) {
        toast.error(`“${item.record.title ?? "Deleted item"}” ${failed}`, {
          description: frappeErrorMessage(failure as FrappeError),
        })
      }
      await revalidate()
      if (from) {
        setLeaving((current) => {
          const next = new Map(current)
          next.delete(item.name)
          return next
        })
      }
    },
    [undo, revalidate]
  )

  /** Until `until`; a row already snoozed is moved to it. */
  const snoozeItem = useCallback(
    (item: InboxItem, until: Date) => {
      const pending = isPending(item)
      void run(
        item,
        pending ? null : "active",
        () => snooze(item.name, until),
        () => `Snoozed until ${snoozeTimePhrase(until)}`,
        pending ? "could not be rescheduled" : "could not be snoozed"
      )
    },
    [run, snooze]
  )

  const unsnoozeItem = useCallback(
    (item: InboxItem) =>
      void run(
        item,
        "snoozed",
        () => unsnooze(item.name),
        () => "Back in your Inbox",
        "could not be unsnoozed"
      ),
    [run, unsnooze]
  )

  return { leaving, snoozeItem, unsnoozeItem }
}
