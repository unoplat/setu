import * as React from "react"

/**
 * Open state and session-draft reset signal for the Submit Feedback dialog.
 * Mounted once in the app shell; opened from the sidebar row or the Search
 * palette. Draft content stays in memory for the current session and clears on
 * confirmed submission or sign-out (`clearFeedbackDraft`).
 */

const openListeners = new Set<() => void>()
const resetListeners = new Set<() => void>()
let open = false
let opener: HTMLElement | null = null

function emitOpen() {
  for (const listener of openListeners) listener()
}

function subscribeOpen(listener: () => void) {
  openListeners.add(listener)
  return () => {
    openListeners.delete(listener)
  }
}

export function openFeedback(origin?: HTMLElement | null) {
  if (open) return
  opener =
    origin ??
    (document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null)
  open = true
  emitOpen()
}

export function closeFeedback() {
  if (!open) return
  open = false
  emitOpen()
  const target = opener
  opener = null
  if (target && target.isConnected) {
    requestAnimationFrame(() => target.focus())
  }
}

export function clearFeedbackDraft() {
  open = false
  opener = null
  emitOpen()
  for (const listener of resetListeners) listener()
}

export function subscribeFeedbackDraftReset(listener: () => void) {
  resetListeners.add(listener)
  return () => {
    resetListeners.delete(listener)
  }
}

export function useFeedbackOpen(): boolean {
  return React.useSyncExternalStore(subscribeOpen, () => open)
}
