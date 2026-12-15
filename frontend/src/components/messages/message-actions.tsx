import * as React from "react"
import { useLinkProps } from "@tanstack/react-router"
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CopyIcon,
  EllipsisIcon,
  MailIcon,
  MailOpenIcon,
  PinIcon,
  PinOffIcon,
  SquarePlusIcon,
  Trash2Icon,
} from "lucide-react"
import type { useMessageActions } from "./use-message-actions"
import {
  ConfirmDialog,
  ConfirmHeader,
  ConfirmFooter,
} from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { RelativeTime } from "@/components/relative-time"
import { useScope } from "@/lib/commands"
import { copyAddress } from "@/lib/links"
import { useMessages, type MessageRow } from "@/lib/messages"

export function MessageDialogs({
  actions,
}: {
  actions: ReturnType<typeof useMessageActions>
}) {
  const { deleting, swap, pinning, pin, clearSwap, confirmDelete } = actions
  return (
    <>
      {swap && (
        <PinLimitDialog
          row={swap}
          busy={pinning}
          onChoose={(name) => void pin(swap, name)}
          onCancel={clearSwap}
        />
      )}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) actions.remove(undefined)
          }}
          onConfirm={confirmDelete}
        >
          <ConfirmHeader
            tone="destructive"
            icon={<Trash2Icon />}
            title="Delete message permanently?"
            description={`“${deleting.title}”, ${deleting.comment_count === 1 ? "its reply" : "all its replies"} and any attachments will be permanently removed. This can't be undone.`}
          />
          <ConfirmFooter
            tone="destructive"
            label="Delete permanently"
            pendingLabel="Deleting…"
            ready
          />
        </ConfirmDialog>
      )}
    </>
  )
}

export function MessageMenu({
  row,
  actions,
  createTask,
}: {
  row: MessageRow
  actions: ReturnType<typeof useMessageActions>
  createTask?: () => void
}) {
  const { href } = useLinkProps({
    to: "/projects/$name/messages/$message",
    params: { name: row.project, message: row.name },
  })
  const [open, setOpen] = React.useState(false)
  useScope("confirm", open)
  const markRead = !createTask && row.is_unread
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative max-md:size-11"
            aria-label={`Actions for ${row.title}`}
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 max-md:*:min-h-11">
        {!row.is_archived && row.can_pin !== false && (
          <DropdownMenuItem onClick={() => void actions.pin(row)}>
            {row.is_pinned ? <PinOffIcon /> : <PinIcon />}
            {row.is_pinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void actions.read(row)}>
          {markRead ? <MailOpenIcon /> : <MailIcon />}
          {markRead ? "Mark read" : "Mark unread"}
        </DropdownMenuItem>
        {createTask && (
          <DropdownMenuItem onClick={createTask}>
            <SquarePlusIcon />
            Create task…
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() =>
            void copyAddress(new URL(href ?? "", window.location.origin).href)
          }
        >
          <CopyIcon />
          Copy link
        </DropdownMenuItem>
        {row.can_archive !== false && (
          <DropdownMenuItem onClick={() => void actions.archive(row)}>
            {row.is_archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
            {row.is_archived ? "Restore" : "Archive"}
          </DropdownMenuItem>
        )}
        {row.can_delete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => actions.remove(row)}
            >
              <Trash2Icon />
              Delete permanently…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PinLimitDialog({
  row,
  busy,
  onChoose,
  onCancel,
}: {
  row: MessageRow
  busy: boolean
  onChoose: (name?: string) => void
  onCancel: () => void
}) {
  useScope("confirm")
  const { data, error, isFetching, refetch } = useMessages(row.project)
  const pins = data?.message.filter((m) => m.is_pinned).toReversed()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel()
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogTitle>All 5 pins are in use</DialogTitle>
        <DialogDescription>
          Choose a message to unpin. “{row.title}” will take its place. The old
          message will stay on the board.
        </DialogDescription>
        {error ? (
          <Button onClick={() => void refetch()}>Try again</Button>
        ) : !pins || isFetching ? (
          "Loading pins…"
        ) : pins.length < 5 ? (
          <Button disabled={busy} onClick={() => onChoose()}>
            A spot opened. Pin message
          </Button>
        ) : (
          <ul className="divide-y border-y">
            {pins.map((pin) => (
              <li
                key={pin.name}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 text-sm font-medium">
                  <p className="truncate">{pin.title}</p>
                  <span className="text-xs text-muted-foreground">
                    Posted <RelativeTime value={pin.creation} />
                  </span>
                </div>
                <Button
                  variant="outline"
                  className="max-md:min-h-11"
                  disabled={busy}
                  onClick={() => onChoose(pin.name)}
                >
                  Unpin &amp; replace
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button
          variant="ghost"
          className="justify-self-end"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </DialogContent>
    </Dialog>
  )
}
