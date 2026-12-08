import type { ColumnVisibilityState, Updater } from "@tanstack/react-table"
import { create } from "zustand"
import { persist, type PersistStorage } from "zustand/middleware"

import { getColumnVisibilityKey } from "@/lib/constants/local-storage"

/**
 * Per-device table preferences: which columns each DataTable shows, by its
 * `tableId`. Persisted to localStorage with Zustand's `persist` middleware
 * (https://zustand.docs.pmnd.rs/integrations/persisting-store-data), so it
 * survives reloads and sign-out; it is deliberately not registered with the
 * logout reset in lib/client-state.ts.
 *
 * As in lib/board-view.ts: only hooks are exported, each selects one value,
 * and the actions live in a stable object that is never persisted.
 */

const STORAGE_KEY = "envision:table-prefs"
const STORAGE_VERSION = 1

/** Before this store each table kept its own key, `data-table-visibility-<id>`. */
const LEGACY_PREFIX = getColumnVisibilityKey("")

type VisibilityByTable = Readonly<
  Partial<Record<string, ColumnVisibilityState>>
>

interface PersistedTablePrefs {
  visibility: VisibilityByTable
}

interface TablePrefsStore extends PersistedTablePrefs {
  actions: {
    /** The table changed which columns it shows (TanStack's `Updater`). */
    columnVisibilityChanged: (
      tableId: string,
      updater: Updater<ColumnVisibilityState>
    ) => void
  }
}

// One shared object: a fresh `{}` per selector call would make Zustand see a
// new value on every render and loop.
const NO_VISIBILITY: ColumnVisibilityState = Object.freeze({})

function isColumnVisibility(value: unknown): value is ColumnVisibilityState {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every((visible) => typeof visible === "boolean")
  )
}

/** Keeps only well-formed entries, so a bad value can never break a table. */
function sanitizeVisibility(
  value: unknown
): Record<string, ColumnVisibilityState> {
  const result: Record<string, ColumnVisibilityState> = {}
  if (!value || typeof value !== "object" || Array.isArray(value)) return result
  for (const [tableId, visibility] of Object.entries(value)) {
    if (isColumnVisibility(visibility)) result[tableId] = visibility
  }
  return result
}

function getLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    // Accessing `localStorage` itself throws when storage is blocked.
    return null
  }
}

/**
 * JSON storage that never throws: unreadable or corrupted entries hydrate as
 * empty, and failed writes (private mode, quota) keep the state in memory.
 */
const safeStorage: PersistStorage<PersistedTablePrefs> = {
  getItem: (name) => {
    try {
      const raw = getLocalStorage()?.getItem(name)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    try {
      getLocalStorage()?.setItem(name, JSON.stringify(value))
    } catch {
      // Keep the preference in memory for this session.
    }
  },
  removeItem: (name) => {
    try {
      getLocalStorage()?.removeItem(name)
    } catch {
      // Nothing to clean up.
    }
  },
}

/**
 * One-time move of the per-table legacy keys into this store's key, before
 * the store hydrates. A table already in the new store keeps its entry; each
 * legacy key is removed once it has been carried over.
 */
function migrateLegacyKeys() {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    const legacyKeys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(LEGACY_PREFIX)) legacyKeys.push(key)
    }
    if (legacyKeys.length === 0) return

    const stored = safeStorage.getItem(STORAGE_KEY) as {
      state?: unknown
      version?: unknown
    } | null
    const current =
      stored && stored.version === STORAGE_VERSION
        ? sanitizeVisibility(
            (stored.state as Partial<PersistedTablePrefs> | undefined)
              ?.visibility
          )
        : {}
    const visibility = { ...current }
    for (const key of legacyKeys) {
      const tableId = key.slice(LEGACY_PREFIX.length)
      if (Object.hasOwn(visibility, tableId)) continue
      try {
        const parsed: unknown = JSON.parse(storage.getItem(key) ?? "null")
        if (isColumnVisibility(parsed)) visibility[tableId] = parsed
      } catch {
        // A corrupted legacy entry is dropped.
      }
    }
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { visibility }, version: STORAGE_VERSION })
    )
    for (const key of legacyKeys) storage.removeItem(key)
  } catch {
    // Blocked or full storage: legacy keys stay put and are retried next load.
  }
}

migrateLegacyKeys()

const useTablePrefsStore = create<TablePrefsStore>()(
  persist(
    (set) => ({
      visibility: {},
      actions: {
        columnVisibilityChanged: (tableId, updater) =>
          set((state) => {
            const previous = state.visibility[tableId] ?? NO_VISIBILITY
            const next =
              typeof updater === "function" ? updater(previous) : updater
            if (next === previous) return state
            return { visibility: { ...state.visibility, [tableId]: next } }
          }),
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: safeStorage,
      // Only the data; the actions object is rebuilt by the store itself.
      partialize: (state): PersistedTablePrefs => ({
        visibility: state.visibility,
      }),
      // No earlier version of this key exists; anything else is sanitized.
      migrate: (persistedState): PersistedTablePrefs => ({
        visibility: sanitizeVisibility(
          (persistedState as Partial<PersistedTablePrefs> | undefined)
            ?.visibility
        ),
      }),
      // Validate whatever came out of storage before it reaches the tables.
      merge: (persistedState, currentState) => ({
        ...currentState,
        visibility: sanitizeVisibility(
          (persistedState as Partial<PersistedTablePrefs> | undefined)
            ?.visibility
        ),
      }),
    }
  )
)

// Another tab changed the preferences: reload them from storage.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      void useTablePrefsStore.persist.rehydrate()
    }
  })
}

/** The remembered column visibility of one table (`{}` when none). */
export function useColumnVisibility(tableId: string): ColumnVisibilityState {
  return useTablePrefsStore(
    (state) => state.visibility[tableId] ?? NO_VISIBILITY
  )
}

export function useTablePrefsActions() {
  return useTablePrefsStore((state) => state.actions)
}
