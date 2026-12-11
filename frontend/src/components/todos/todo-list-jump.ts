/** Sentinel key representing the "Not in a list" section for collapse & jump state. */
export const LOOSE_LIST_KEY = "__none__"

const COLLAPSED_STORAGE_KEY = "envision:todo-collapsed-lists"

export function todoListDomId(listKey: string): string {
  return listKey === LOOSE_LIST_KEY ? "todo-list-none" : `todo-list-${listKey}`
}

export function readCollapsedLists(): Set<string> {
  if (typeof window === "undefined") return new Set()
  try {
    const raw = window.localStorage.getItem(COLLAPSED_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter((item): item is string => typeof item === "string")
      )
    }
  } catch {
    // Ignore storage errors (private browsing, quota, corrupted value).
  }
  return new Set()
}

export function writeCollapsedLists(collapsed: ReadonlySet<string>): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      COLLAPSED_STORAGE_KEY,
      JSON.stringify(Array.from(collapsed))
    )
  } catch {
    // Ignore storage errors.
  }
}

type JumpListener = (listKey: string) => void
const jumpListeners = new Set<JumpListener>()
let pendingJumpKey: string | null = null

/** Subscribe from TodosPage to expand & scroll to a list when clicked in the sidebar. */
export function subscribeTodoListJump(listener: JumpListener): () => void {
  jumpListeners.add(listener)
  if (pendingJumpKey !== null) {
    const key = pendingJumpKey
    pendingJumpKey = null
    queueMicrotask(() => listener(key))
  }
  return () => {
    jumpListeners.delete(listener)
  }
}

/** Request scrolling to a list section on My todos (auto-expanding if folded). */
export function jumpToTodoList(listKey: string): void {
  if (jumpListeners.size === 0) {
    pendingJumpKey = listKey
    return
  }
  for (const listener of jumpListeners) {
    listener(listKey)
  }
}
