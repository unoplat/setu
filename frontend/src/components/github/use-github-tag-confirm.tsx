import * as React from "react"

import {
  PublishToGitHubDialog,
  type PublishTarget,
} from "@/components/github/publish-dialog"
import {
  StopSyncDialog,
  type StopSyncTarget,
} from "@/components/github/stop-sync-dialog"
import { hasGitHubTag, hasSyncTag } from "@/lib/github"

/** A tags field's change, which may first need the publish confirm. */
export type ConfirmTags = (
  current: string[],
  next: string[],
  apply: (tags: string[]) => void
) => void

/** Applies every tag change at once: for forms that need no confirm. */
export const applyTags: ConfirmTags = (_current, next, apply) => apply(next)

type PendingTags =
  | {
      kind: "publish"
      tags: string[]
      apply: (tags: string[]) => void
      target: PublishTarget
    }
  | {
      kind: "stop"
      tags: string[]
      apply: (tags: string[]) => void
      target: StopSyncTarget
    }

/**
 * Guards a tags field. Adding `github` when that would publish (`target` is
 * set) opens the publish confirm; removing the last sync label from a linked
 * Task (`stopSync` is set) opens the stop-syncing confirm. The tags are
 * applied, and so saved, only once confirmed. Every other change applies at
 * once.
 */
export function useGitHubTagConfirm(
  target: PublishTarget | null,
  {
    creating = false,
    stopSync = null,
  }: { creating?: boolean; stopSync?: StopSyncTarget | null } = {}
) {
  const [pending, setPending] = React.useState<PendingTags | null>(null)

  const confirmTags = React.useCallback<ConfirmTags>(
    (current, next, apply) => {
      if (stopSync && hasSyncTag(current) && !hasSyncTag(next)) {
        setPending({ kind: "stop", tags: next, apply, target: stopSync })
      } else if (target && !hasGitHubTag(current) && hasGitHubTag(next)) {
        setPending({ kind: "publish", tags: next, apply, target })
      } else {
        apply(next)
      }
    },
    [target, stopSync]
  )

  const close = (open: boolean) => {
    if (!open) setPending(null)
  }
  const confirm = () => {
    pending?.apply(pending.tags)
    return Promise.resolve()
  }

  const dialog = (
    <>
      <PublishToGitHubDialog
        open={pending?.kind === "publish"}
        onOpenChange={close}
        // Kept from when it opened, so a refresh cannot change what was read.
        target={pending?.kind === "publish" ? pending.target : target}
        creating={creating}
        label={creating ? "Add tag" : "Add tag and publish"}
        pendingLabel="Adding…"
        onConfirm={confirm}
      />
      <StopSyncDialog
        open={pending?.kind === "stop"}
        onOpenChange={close}
        target={pending?.kind === "stop" ? pending.target : stopSync}
        onConfirm={confirm}
      />
    </>
  )

  return { confirmTags, dialog }
}
