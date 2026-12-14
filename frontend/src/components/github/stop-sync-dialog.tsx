import { UnlinkIcon } from "lucide-react"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"

/**
 * Removing a linked Task's last sync label (`github`, or `origin-github` on a
 * Task imported from GitHub) unlinks it and its Subtasks for good
 * (setu.github.links.unlink_untagged). The Issue stays on GitHub as it is.
 * The server unlinks; this only asks first.
 */

/** What removing the label stops. */
export interface StopSyncTarget {
  /** null before its Issue exists, or before the Task's GitHub state loads. */
  issueNumber: number | null
  /** Subtasks that stop with it, as far as this page knows. */
  subtasks: number
}

export function StopSyncDialog({
  open,
  onOpenChange,
  target,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: StopSyncTarget | null
  onConfirm: () => Promise<void>
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
    >
      <ConfirmHeader
        tone="destructive"
        icon={<UnlinkIcon />}
        title="Stop syncing with GitHub?"
        description={stopSyncText(target)}
      />
      <ConfirmFooter
        tone="destructive"
        label="Remove tag and stop syncing"
        pendingLabel="Removing…"
        ready
      />
    </ConfirmDialog>
  )
}

function stopSyncText(target: StopSyncTarget | null): string {
  const subtasks = target?.subtasks ?? 0
  const who =
    subtasks === 1
      ? "This task and its subtask stop"
      : subtasks > 1
        ? `This task and its ${subtasks} subtasks stop`
        : "This task stops"
  const issue = target?.issueNumber ? `issue #${target.issueNumber}` : "GitHub"
  return `${who} syncing with ${issue} for good. The task and the issue are both kept, and it can't be linked again.`
}
