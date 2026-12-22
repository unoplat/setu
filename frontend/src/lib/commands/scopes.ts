import { useLayoutEffect } from "react"
import { getHotkeyManager, useHotkeyScopesState } from "@tanstack/react-hotkeys"

import { SCOPES, type CommandScope } from "./registry"

/** Activate a page or focused region, suspending other scopes for modals. */
export function useScope(scope: CommandScope, active = true) {
  useLayoutEffect(() => {
    if (!active) return
    return getHotkeyManager().activateScope(scope, {
      exclusive: SCOPES[scope].modal,
    })
  }, [scope, active])
}

export function useScopeStack() {
  return useHotkeyScopesState().active
}
