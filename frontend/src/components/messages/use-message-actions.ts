import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"
import { toast } from "sonner"
import { frappeExceptionType, frappeErrorMessage } from "@/lib/frappe-error"
import {
  useBoardActions,
  type MessageRow,
  type MessageDetail,
} from "@/lib/messages"

export function showFailure(error: unknown) {
  toast.error(frappeErrorMessage(error as FrappeError))
}

export function useMessageActions(back?: () => void) {
  const actions = useBoardActions()
  const [deleting, setDeleting] = React.useState<MessageRow>()
  const [swap, setSwap] = React.useState<MessageRow>()
  const [pinning, setPinning] = React.useState(false)
  async function pin(row: MessageRow, replace?: string) {
    if (row.is_archived || row.can_pin === false || pinning) return
    setPinning(true)
    try {
      await actions.pin(row, replace)
      setSwap(undefined)
      toast.success(row.is_pinned ? "Message unpinned" : "Message pinned")
    } catch (error) {
      if (frappeExceptionType(error) === "PinLimitError") setSwap(row)
      else showFailure(error)
    } finally {
      setPinning(false)
    }
  }
  async function archive(row: MessageRow) {
    if (row.can_archive === false) return
    try {
      const { message } = await actions.archive(row)
      if (row.is_archived) {
        toast.success("Message restored")
        return
      }
      toast.success("Message archived", {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: () =>
            void actions
              .archive(message, message.was_pinned)
              .catch(showFailure),
        },
      })
    } catch (error) {
      showFailure(error)
    }
  }
  async function read(row: MessageRow) {
    try {
      await actions.read(row, Boolean(back) || !row.is_unread)
      back?.()
    } catch (error) {
      showFailure(error)
    }
  }
  return {
    pin,
    archive,
    read,
    remove: setDeleting,
    deleting,
    swap,
    pinning,
    clearSwap: () => setSwap(undefined),
    confirmDelete: async () => {
      if (!deleting) return
      await actions.remove(deleting)
      toast.success("Message deleted")
      back?.()
    },
    follow: (row: MessageDetail) => actions.follow(row),
    markRead: actions.read,
    readAll: (project: string) => actions.readAll(project),
  }
}
