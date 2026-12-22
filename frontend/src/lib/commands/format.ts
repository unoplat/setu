import {
  detectPlatform,
  formatForDisplay,
  type Hotkey,
  type HotkeyChord,
} from "@tanstack/react-hotkeys"

/** Match the labels in shortcut settings and key hints. */
export function formatBinding(binding: Hotkey | null): string {
  if (!binding) return ""
  if (typeof binding !== "string") {
    return binding.map((key) => formatForDisplay(key)).join(" then ")
  }
  const platform = detectPlatform()
  return formatForDisplay(binding, {
    platform,
    separatorToken: platform === "mac" ? "" : "+",
  })
}

export function chordTokens(chord: HotkeyChord): string[] {
  return formatForDisplay(chord, { parts: true })
}
