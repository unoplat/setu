import { create } from "zustand"

import { registerStoreReset } from "@/lib/client-state"

/**
 * What Settings → Feedback remembers outside its forms: whether the admin is
 * changing the reply email, and when "Resend code" becomes available again.
 * Kept in a store so the resend cooldown survives switching Settings tabs.
 *
 * The cooldown is an instant (`resendAvailableAt`, epoch ms), never a ticking
 * counter: the component derives the seconds left while it is on screen.
 *
 * Zustand, as in lib/inbox-store.ts: only hooks are exported, each selects one
 * value, and the actions, named for what happened, live in a stable object.
 */

export const RESEND_COOLDOWN_MS = 30_000

interface FeedbackSettingsStore {
  editingEmail: boolean
  /** Epoch ms when "Resend code" is allowed again; 0 = right away. */
  resendAvailableAt: number
  actions: {
    emailEditStarted: () => void
    emailEditCancelled: () => void
    codeSent: () => void
    enrollmentFinished: () => void
  }
}

const useFeedbackSettingsStore = create<FeedbackSettingsStore>()((set) => ({
  editingEmail: false,
  resendAvailableAt: 0,
  actions: {
    emailEditStarted: () => set({ editingEmail: true }),
    emailEditCancelled: () => set({ editingEmail: false }),
    codeSent: () =>
      set({
        editingEmail: false,
        resendAvailableAt: Date.now() + RESEND_COOLDOWN_MS,
      }),
    enrollmentFinished: () =>
      set({ editingEmail: false, resendAvailableAt: 0 }),
  },
}))

// Signing out forgets an email change in progress and the resend cooldown.
registerStoreReset(useFeedbackSettingsStore)

export function useFeedbackEditingEmail(): boolean {
  return useFeedbackSettingsStore((state) => state.editingEmail)
}

export function useFeedbackResendAvailableAt(): number {
  return useFeedbackSettingsStore((state) => state.resendAvailableAt)
}

export function useFeedbackSettingsActions() {
  return useFeedbackSettingsStore((state) => state.actions)
}
