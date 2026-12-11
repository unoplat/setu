import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/**
 * Which Project groups each grouped list has collapsed (Paper:
 * Envision-Erpnext, "Project groups"): Home's Needs you and Milestones due,
 * the My tasks list and the Inbox. Every group starts expanded; the store
 * keeps only the ones the user folded, by list id and then Project name.
 *
 * A per-device preference, persisted to localStorage like
 * lib/table-prefs-store.ts and, like it, kept on sign-out. Only hooks are
 * exported, each selects one value, and the actions live in a stable object
 * that is never persisted.
 */

const STORAGE_KEY = "envision:group-collapse"
const STORAGE_VERSION = 1

/** The lists that group rows by Project. */
export type GroupedListId =
  | "needs-you"
  | "milestones-due"
  | "my-tasks"
  | `my-tasks::${string}`
  | "inbox"

type CollapsedByList = Readonly<Partial<Record<string, readonly string[]>>>

interface PersistedGroupCollapse {
  collapsed: CollapsedByList
}

interface GroupCollapseStore extends PersistedGroupCollapse {
  actions: {
    /** The user opened or closed one Project's group. */
    groupToggled: (list: GroupedListId, project: string, open: boolean) => void
    /** "Collapse all": every group the list shows now. */
    allCollapsed: (list: GroupedListId, projects: readonly string[]) => void
    /** "Expand all". */
    allExpanded: (list: GroupedListId) => void
  }
}

// One shared empty, so a list nothing was folded in keeps its identity.
const NONE_COLLAPSED: readonly string[] = Object.freeze([])

function sanitize(value: unknown): Record<string, string[]> {
  const result: Record<string, string[]> = {}
  if (!value || typeof value !== "object" || Array.isArray(value)) return result
  for (const [list, projects] of Object.entries(value)) {
    if (
      Array.isArray(projects) &&
      projects.every((project) => typeof project === "string")
    ) {
      result[list] = projects
    }
  }
  return result
}

const useGroupCollapseStore = create<GroupCollapseStore>()(
  persist(
    (set) => ({
      collapsed: {},
      actions: {
        groupToggled: (list, project, open) =>
          set((state) => {
            const current = state.collapsed[list] ?? NONE_COLLAPSED
            const has = current.includes(project)
            if (open !== has) return state
            const next = open
              ? current.filter((name) => name !== project)
              : [...current, project]
            return { collapsed: { ...state.collapsed, [list]: next } }
          }),
        allCollapsed: (list, projects) =>
          set((state) => ({
            collapsed: {
              ...state.collapsed,
              [list]: [
                ...new Set([
                  ...(state.collapsed[list] ?? NONE_COLLAPSED),
                  ...projects,
                ]),
              ],
            },
          })),
        allExpanded: (list) =>
          set((state) =>
            state.collapsed[list]?.length
              ? { collapsed: { ...state.collapsed, [list]: NONE_COLLAPSED } }
              : state
          ),
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      // createJSONStorage swallows a missing localStorage (blocked storage),
      // keeping the state in memory for the session.
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedGroupCollapse => ({
        collapsed: state.collapsed,
      }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        collapsed: sanitize(
          (persistedState as Partial<PersistedGroupCollapse> | undefined)
            ?.collapsed
        ),
      }),
    }
  )
)

/** The Project names a list has collapsed. */
export function useCollapsedGroups(list: GroupedListId): readonly string[] {
  return useGroupCollapseStore(
    (state) => state.collapsed[list] ?? NONE_COLLAPSED
  )
}

export function useGroupCollapseActions() {
  return useGroupCollapseStore((state) => state.actions)
}
