import { create } from "zustand"

import { registerStoreReset } from "@/lib/client-state"

/**
 * Open state of the Create Project wizard. One dialog instance lives in the
 * app shell; buttons, the palette and the `project.new` command all call
 * `openCreateProject()` instead of owning their own dialog.
 */
const useCreateProjectStore = create<{ open: boolean }>()(() => ({
  open: false,
}))

// Signing out closes the wizard.
registerStoreReset(useCreateProjectStore)

export function openCreateProject() {
  useCreateProjectStore.setState({ open: true })
}

export function closeCreateProject() {
  useCreateProjectStore.setState({ open: false })
}

export function useCreateProjectOpen(): boolean {
  return useCreateProjectStore((state) => state.open)
}
