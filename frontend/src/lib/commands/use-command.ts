import { useHotkey } from "@tanstack/react-hotkeys"

import { bindingKey, useBinding } from "./bindings"
import { COMMANDS, type CommandId } from "./registry"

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
  // ProseMirror prevents every Enter, even when no editor shortcut ran.
  // Check the effective chord so Escape and other rebindings still respect
  // the provider's ignoreDefaultPrevented policy.
  const key = bindingKey(useBinding(id))
  const editorEnter = key === "Mod+Enter" || key === "Mod+Shift+Enter"
  useHotkey(
    COMMANDS[id],
    handler,
    editorEnter ? { ...options, ignoreDefaultPrevented: false } : options
  )
}
