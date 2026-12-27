/**
 * Mod+Enter presses no handler inside an editor used. ProseMirror prevents
 * every Enter, so `defaultPrevented` alone can't tell "the slash menu took it"
 * from "nothing did". The editor marks the latter (UnclaimedEnter in
 * create-project/description-extensions.ts) and `useCommand` reads it.
 */
const unclaimed = new WeakSet<Event>()

export function markUnclaimedEnter(event: KeyboardEvent) {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    unclaimed.add(event)
  }
}

export function isUnclaimedEnter(event: Event) {
  return unclaimed.has(event)
}
