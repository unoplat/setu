import { create } from "zustand"

import { registerClientStateReset } from "@/lib/client-state"

/**
 * Open state and session-draft key for the Submit Feedback dialog. Mounted
 * once in the app shell; opened from the sidebar row or the Search palette.
 * Draft content stays in memory for the current session: the dialog keys its
 * draft on `draftKey`, so bumping it (confirmed submission or sign-out)
 * remounts an empty draft.
 *
 * Zustand, as in lib/inbox-store.ts: only hooks and the imperative helpers
 * below are exported, each hook selects one value, and the actions, named for
 * what happened, live in a stable object of their own.
 */

interface FeedbackStore {
  open: boolean
  draftKey: number
  actions: {
    opened: (origin?: HTMLElement | null) => void
    closed: () => void
    draftCleared: () => void
  }
}

// The element focus returns to on close. Not reactive state: nothing renders
// from it, and keeping a DOM node in the store would only cause re-renders.
let opener: HTMLElement | null = null

const useFeedbackStore = create<FeedbackStore>()((set, get) => ({
  open: false,
  draftKey: 0,
  actions: {
    opened: (origin) => {
      if (get().open) return
      opener =
        origin ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null)
      set({ open: true })
    },
    closed: () => {
      if (!get().open) return
      set({ open: false })
      const target = opener
      opener = null
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus())
      }
    },
    draftCleared: () => {
      opener = null
      set((state) => ({ open: false, draftKey: state.draftKey + 1 }))
    },
  },
}))

// Signing out closes the dialog and drops the draft.
registerClientStateReset(() =>
  useFeedbackStore.getState().actions.draftCleared()
)

export function openFeedback(origin?: HTMLElement | null) {
  useFeedbackStore.getState().actions.opened(origin)
}

export function closeFeedback() {
  useFeedbackStore.getState().actions.closed()
}

export function clearFeedbackDraft() {
  useFeedbackStore.getState().actions.draftCleared()
}

export function useFeedbackOpen(): boolean {
  return useFeedbackStore((state) => state.open)
}

export function useFeedbackDraftKey(): number {
  return useFeedbackStore((state) => state.draftKey)
}

export function useFeedbackActions() {
  return useFeedbackStore((state) => state.actions)
}
