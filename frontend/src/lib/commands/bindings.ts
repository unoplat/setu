import { useEffect } from "react"
import {
  getHotkeyManager,
  normalizeHotkey,
  resolveAppHotkey,
  resolvePlatformHotkey,
  useAppHotkeys,
  validateHotkey,
  type CustomHotkeys,
  type Hotkey,
  type HotkeyChord,
} from "@tanstack/react-hotkeys"
import { create } from "zustand"

import { COMMANDS, isCommandId, type CommandId } from "./registry"

// Only device preferences live here. TanStack owns the effective bindings,
// validation and conflict checks. Keep the disk format readable by older tabs.
const STORAGE_KEY = "envision:command-bindings"

// Unknown key names are warnings in TanStack, but an unreachable shortcut
// must not replace a working default when restoring old device preferences.
function parseSavedBinding(binding: unknown): Hotkey | null | undefined {
  if (binding === null) return null
  if (typeof binding !== "object" || !("kind" in binding)) return undefined

  if (binding.kind === "hotkey" && "hotkey" in binding) {
    const key = binding.hotkey
    if (typeof key === "string" && isKnownKey(key)) return key
  }
  if (binding.kind === "sequence" && "keys" in binding) {
    const keys = binding.keys
    if (Array.isArray(keys) && keys.length > 0 && keys.every(isKnownKey))
      return keys
  }
  return undefined
}

function isKnownKey(key: unknown): key is HotkeyChord {
  if (typeof key !== "string") return false
  const result = validateHotkey(key)
  return result.valid && result.warnings.length === 0
}

function readOverrides(): CustomHotkeys {
  const overrides: CustomHotkeys = {}
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")
    if (!saved || typeof saved !== "object") return overrides
    for (const [id, binding] of Object.entries(saved)) {
      if (!isCommandId(id)) continue
      const hotkey = parseSavedBinding(binding)
      if (hotkey !== undefined) overrides[id] = hotkey
    }
  } catch {
    // Blocked storage or malformed JSON: use the defaults.
  }
  return overrides
}

const useOverrides = create<CustomHotkeys>(() => readOverrides())

export function useSavedHotkeys() {
  useEffect(() => {
    function reload(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) {
        useOverrides.setState(readOverrides(), true)
      }
    }
    window.addEventListener("storage", reload)
    return () => window.removeEventListener("storage", reload)
  }, [])
  return useOverrides()
}

function serialize(binding: Hotkey | null) {
  if (binding === null) return null
  return typeof binding === "string"
    ? { kind: "hotkey", hotkey: binding }
    : { kind: "sequence", keys: binding }
}

/** Replace the entire snapshot so cleared and reset shortcuts stay cleared. */
export function saveHotkeys(overrides: CustomHotkeys) {
  useOverrides.setState(overrides, true)
  try {
    const entries = Object.entries(overrides)
    if (!entries.length) localStorage.removeItem(STORAGE_KEY)
    else {
      const saved = Object.fromEntries(
        entries.map(([id, binding]) => [id, serialize(binding)])
      )
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
    }
  } catch {
    // Private mode: changes still work for this session.
  }
}

/** Non-React Escape handlers read the latest binding, even after a rebind. */
export function getBinding(id: CommandId) {
  const store = getHotkeyManager().appHotkeys.state
  return resolvePlatformHotkey(resolveAppHotkey(COMMANDS[id], store).hotkey)
}

export function useBinding(id: CommandId) {
  return resolvePlatformHotkey(useAppHotkeys()[id].hotkey)
}

export function bindingKey(binding: Hotkey | null): string | null {
  if (!binding) return null
  return typeof binding === "string"
    ? normalizeHotkey(binding)
    : binding.map((step) => normalizeHotkey(step)).join(" ")
}
