/**
 * Shared logout-reset registry for session-scoped Zustand stores.
 *
 * Follows Zustand v5's "How to reset state" pattern:
 * https://zustand.docs.pmnd.rs/guides/how-to-reset-state
 *
 * Only session/user-scoped UI stores (open overlays, board/inbox memory,
 * pending cooldowns) should register here. Device preferences persisted in
 * localStorage (keyboard shortcuts, table column visibility) stay outside
 * this registry so they survive sign-out.
 */

export interface ResettableStore<T> {
  getInitialState: () => T
  setState: (nextState: T, replace: true) => void
}

const resetters = new Set<() => void>()

/**
 * Register a custom cleanup callback to run on logout.
 * Use this when a store needs extra cleanup beyond restoring initial state
 * (for example, clearing non-reactive closure refs or bumping a remount key).
 */
export function registerClientStateReset(reset: () => void): () => void {
  resetters.add(reset)
  return () => {
    resetters.delete(reset)
  }
}

/**
 * Register a Zustand store so logout restores it to its initial state using
 * `store.setState(store.getInitialState(), true)`.
 */
export function registerStoreReset<T>(store: ResettableStore<T>): () => void {
  return registerClientStateReset(() => {
    store.setState(store.getInitialState(), true)
  })
}

/** Reset every registered session-scoped client store (called on sign-out). */
export function resetClientState(): void {
  for (const reset of resetters) {
    reset()
  }
}
