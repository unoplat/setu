import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/**
 * How My tasks is laid out on this device (Paper: Envision-Erpnext, My
 * tasks): as the Board, with a row per Project, or as a list, grouped by
 * Project (the default) or by due date. A per-device preference, persisted
 * to localStorage and kept on sign-out, like lib/table-prefs-store.ts.
 */

export type MyTasksLayout = "board" | "list"
export type MyTasksGroupBy = "project" | "due"

interface PersistedMyTasksLayout {
  layout: MyTasksLayout
  groupBy: MyTasksGroupBy
}

interface MyTasksLayoutStore extends PersistedMyTasksLayout {
  actions: {
    layoutChosen: (layout: MyTasksLayout) => void
    groupByChosen: (groupBy: MyTasksGroupBy) => void
  }
}

const DEFAULTS: PersistedMyTasksLayout = { layout: "board", groupBy: "project" }

const useMyTasksLayoutStore = create<MyTasksLayoutStore>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      actions: {
        layoutChosen: (layout) => set({ layout }),
        groupByChosen: (groupBy) => set({ groupBy }),
      },
    }),
    {
      name: "envision:my-tasks-layout",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedMyTasksLayout => ({
        layout: state.layout,
        groupBy: state.groupBy,
      }),
      // Anything unknown from storage falls back to the defaults.
      merge: (persistedState, currentState) => {
        const stored = persistedState as Partial<PersistedMyTasksLayout> | null
        return {
          ...currentState,
          layout: stored?.layout === "list" ? "list" : DEFAULTS.layout,
          groupBy: stored?.groupBy === "due" ? "due" : DEFAULTS.groupBy,
        }
      },
    }
  )
)

export function useMyTasksLayout(): MyTasksLayout {
  return useMyTasksLayoutStore((state) => state.layout)
}

export function useMyTasksGroupBy(): MyTasksGroupBy {
  return useMyTasksLayoutStore((state) => state.groupBy)
}

export function useMyTasksLayoutActions() {
  return useMyTasksLayoutStore((state) => state.actions)
}
