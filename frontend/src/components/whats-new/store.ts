import { create } from "zustand"
import { persist } from "zustand/middleware"

import { registerClientStateReset } from "@/lib/client-state"

/**
 * Open state of the What's new dialog, and the newest release the person has
 * already seen. The open state is session-only; `seenVersion` is a device
 * preference kept in localStorage, so the unread dot survives sign-out.
 */

interface WhatsNewStore {
  open: boolean
  seenVersion: string | null
  actions: {
    opened: () => void
    closed: () => void
    seen: (version: string) => void
  }
}

const useWhatsNewStore = create<WhatsNewStore>()(
  persist(
    (set) => ({
      open: false,
      seenVersion: null,
      actions: {
        opened: () => set({ open: true }),
        closed: () => set({ open: false }),
        seen: (version) => set({ seenVersion: version }),
      },
    }),
    {
      name: "envision:whats-new",
      version: 1,
      partialize: (state) => ({ seenVersion: state.seenVersion }),
    }
  )
)

registerClientStateReset(() => useWhatsNewStore.getState().actions.closed())

export function openWhatsNew() {
  useWhatsNewStore.getState().actions.opened()
}

export function closeWhatsNew() {
  useWhatsNewStore.getState().actions.closed()
}

export function markWhatsNewSeen(version: string) {
  useWhatsNewStore.getState().actions.seen(version)
}

export function useWhatsNewOpen(): boolean {
  return useWhatsNewStore((state) => state.open)
}

export function useWhatsNewSeenVersion(): string | null {
  return useWhatsNewStore((state) => state.seenVersion)
}
