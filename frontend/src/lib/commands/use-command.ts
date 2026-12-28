import { useHotkey } from "@tanstack/react-hotkeys"

import { bindingKey, useBinding } from "./bindings"
import { COMMANDS, type CommandId } from "./registry"
import { isUnclaimedEnter } from "./unclaimed-enter"

export interface UseCommandOptions {
  /** Extra condition on top of scope gating (for example "dialog is open"). */
  enabled?: boolean
}

/** Register the catalog entry, not its default key: the provider applies rebindings. */
export function useCommand(
  id: CommandId,
  handler: (event: KeyboardEvent) => void,
  options: UseCommandOptions = {}
) {
  // ProseMirror prevents every Enter, even one no editor shortcut used. For
  // these chords only, look past that when the editor marked the press as
  // unused; a slash menu or calendar that took the key keeps it. The key is
  // prevented here, not by the manager, so `defaultPrevented` still says
  // whether someone else did. A held key counts once: its repeats would post
  // what the first press only picked. (`requireReset` can't see a first press
  // that a menu took.)
  const key = bindingKey(useBinding(id))
  const editorEnter = key === "Mod+Enter" || key === "Mod+Shift+Enter"
  useHotkey(
    COMMANDS[id],
    editorEnter
      ? (event) => {
          if (event.defaultPrevented && !isUnclaimedEnter(event)) return
          event.preventDefault()
          if (!event.repeat) handler(event)
        }
      : handler,
    editorEnter
      ? { ...options, ignoreDefaultPrevented: false, preventDefault: false }
      : options
  )
}
