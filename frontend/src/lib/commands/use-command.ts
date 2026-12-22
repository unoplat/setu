import { useHotkey } from "@tanstack/react-hotkeys"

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
  useHotkey(COMMANDS[id], handler, options)
}
