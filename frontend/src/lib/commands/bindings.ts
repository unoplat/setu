import { normalizeHotkey, validateHotkey } from "@tanstack/react-hotkeys"
import { useStore } from "zustand"
import { persist, type PersistStorage } from "zustand/middleware"
import { createStore } from "zustand/vanilla"

import {
  COMMANDS,
  getCommand,
  isCommandId,
  listCommands,
  type Binding,
  type CommandDefinition,
  type CommandId,
} from "./registry"

/**
 * Effective bindings = registry defaults + per-user overrides.
 *
 * Overrides are stored in localStorage under one key. `null` means the user
 * unbound the command. Anything malformed is dropped on load so a bad entry
 * can never wedge the app.
 *
 * A vanilla Zustand store with the `persist` middleware holds them, so plain
 * functions (getBinding, setBinding…) and React hooks read the same state:
 * https://zustand.docs.pmnd.rs/apis/create-store
 * https://zustand.docs.pmnd.rs/integrations/persisting-store-data
 * Device preferences: not registered with the logout reset (client-state.ts).
 */

const STORAGE_KEY = "envision:command-bindings"

type Overrides = Partial<Record<CommandId, Binding | null>>

interface PersistedBindings {
  overrides: Overrides
}

interface BindingsState extends PersistedBindings {
  /** Bumped on every change, in this tab or loaded from another. */
  version: number
}

function getLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    return null
  }
}

/**
 * Keeps the storage format bindings always had: the bare overrides map under
 * STORAGE_KEY (no `{ state, version }` envelope), removed when empty. Existing
 * custom bindings load unchanged. Never throws: unreadable JSON hydrates as no
 * overrides, and blocked storage keeps them in memory for the session.
 */
const overridesStorage: PersistStorage<PersistedBindings> = {
  getItem: (name) => {
    try {
      const raw = getLocalStorage()?.getItem(name)
      if (!raw) return null
      return { state: { overrides: JSON.parse(raw) }, version: 0 }
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    try {
      const { overrides } = value.state
      if (Object.keys(overrides).length === 0) {
        getLocalStorage()?.removeItem(name)
      } else {
        getLocalStorage()?.setItem(name, JSON.stringify(overrides))
      }
    } catch {
      // Private mode or blocked storage: overrides stay in memory for the session.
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

function sanitizeOverrides(value: unknown): Overrides {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const result: Overrides = {}
  for (const [id, binding] of Object.entries(value)) {
    if (!isCommandId(id)) continue
    if (binding === null) {
      result[id] = null
    } else if (isBinding(binding)) {
      result[id] = binding
    }
  }
  return result
}

const bindingsStore = createStore<BindingsState>()(
  persist(() => ({ overrides: {}, version: 0 }), {
    name: STORAGE_KEY,
    storage: overridesStorage,
    partialize: (state): PersistedBindings => ({
      overrides: state.overrides,
    }),
    // Runs on load and on every rehydrate (another tab's change): whatever
    // storage held is validated before any shortcut sees it.
    merge: (persistedState, currentState) => ({
      ...currentState,
      overrides: sanitizeOverrides(
        (persistedState as Partial<PersistedBindings> | undefined)?.overrides
      ),
      version: currentState.version + 1,
    }),
  })
)

// Another tab changed the bindings: reload them from storage.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      void bindingsStore.persist.rehydrate()
    }
  })
}

function setOverrides(overrides: Overrides) {
  bindingsStore.setState((state) => ({
    overrides,
    version: state.version + 1,
  }))
}

function effectiveBinding(overrides: Overrides, id: CommandId) {
  return Object.hasOwn(overrides, id)
    ? (overrides[id] ?? null)
    : COMMANDS[id].defaultBinding
}

function isBinding(value: unknown): value is Binding {
  if (!value || typeof value !== "object") return false
  const candidate = value as Partial<Binding>
  if (candidate.kind === "hotkey") {
    return (
      typeof candidate.hotkey === "string" &&
      validateHotkey(candidate.hotkey).valid
    )
  }
  if (candidate.kind === "sequence") {
    return (
      Array.isArray(candidate.keys) &&
      candidate.keys.length > 0 &&
      candidate.keys.every(
        (key) => typeof key === "string" && validateHotkey(key).valid
      )
    )
  }
  return false
}

export function getBinding(id: CommandId): Binding | null {
  return effectiveBinding(bindingsStore.getState().overrides, id)
}

export function isCustomized(id: CommandId): boolean {
  return Object.hasOwn(bindingsStore.getState().overrides, id)
}

export function setBinding(id: CommandId, binding: Binding | null) {
  const next: Overrides = {
    ...bindingsStore.getState().overrides,
    [id]: binding,
  }
  // Setting a command back to its default drops the override entirely.
  if (bindingKey(binding) === bindingKey(COMMANDS[id].defaultBinding)) {
    delete next[id]
  }
  setOverrides(next)
}

export function resetBinding(id: CommandId) {
  const { overrides } = bindingsStore.getState()
  if (!Object.hasOwn(overrides, id)) return
  const next = { ...overrides }
  delete next[id]
  setOverrides(next)
}

export function resetAllBindings() {
  setOverrides({})
}

/** Canonical string for equality checks (`Mod+Shift+E`, `G P`). */
export function bindingKey(binding: Binding | null): string | null {
  if (!binding) return null
  if (binding.kind === "hotkey") return normalizeHotkey(binding.hotkey)
  return binding.keys.map((key) => normalizeHotkey(key)).join(" ")
}

/** Normalised chords of a binding; a plain hotkey is a one-step sequence. */
function bindingSteps(binding: Binding | null): string[] {
  if (!binding) return []
  const keys = binding.kind === "hotkey" ? [binding.hotkey] : binding.keys
  return keys.map((key) => normalizeHotkey(key))
}

/**
 * Two bindings collide when one is a prefix of the other (equal included):
 * `G` fires on the first key of `G then T`, so the sequence can never finish
 * without also running the single-key command.
 */
function stepsCollide(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.every((step, index) => step === long[index])
}

function scopesOverlap(a: CommandDefinition, b: CommandDefinition) {
  return a.scope === b.scope || a.scope === "global" || b.scope === "global"
}

/**
 * Commands that would fire on the same keys as `binding` if it were assigned
 * to `id`. Only commands whose scopes can be active at the same time count;
 * two modal dialogs can happily share `Escape`.
 */
export function findConflicts(
  id: CommandId,
  binding: Binding | null
): CommandDefinition[] {
  const steps = bindingSteps(binding)
  if (steps.length === 0) return []
  const self = getCommand(id)
  return listCommands().filter(
    (other) =>
      other.id !== id &&
      scopesOverlap(self, other) &&
      stepsCollide(steps, bindingSteps(getBinding(other.id)))
  )
}

/** React subscription to one command's effective binding. */
export function useBinding(id: CommandId): Binding | null {
  return useStore(bindingsStore, (state) =>
    effectiveBinding(state.overrides, id)
  )
}

/** Re-renders whenever any binding changes; returns a monotonic version. */
export function useBindingsVersion(): number {
  return useStore(bindingsStore, (state) => state.version)
}
