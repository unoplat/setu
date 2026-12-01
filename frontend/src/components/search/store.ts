import * as React from "react"
import { create } from "zustand"

import { registerClientStateReset } from "@/lib/client-state"

/**
 * State of the search palette. One palette lives in the app shell
 * (search-palette.tsx); the sidebar's Search row, the phone tab bar and the
 * `palette.open` command all call these instead of owning their own dialog.
 *
 * Zustand, as in lib/board-view.ts: hooks select one value each, and the
 * open state, the query and the opening count change together, so the
 * palette never renders a new opening with the last one's query.
 */

interface PaletteStore {
  open: boolean
  query: string
  /**
   * Counts openings, so a search answer kept from an earlier one is never
   * shown (lib/search's useRecordSearch). Only ever goes up, sign-out too.
   */
  opening: number
}

const usePaletteStore = create<PaletteStore>()(() => ({
  open: false,
  query: "",
  opening: 0,
}))

const changeHandlers = new Set<(open: boolean) => void>()

export function setPaletteOpen(next: boolean) {
  if (next === usePaletteStore.getState().open) return
  // Synchronously, in the caller's event, ahead of the store's change and so
  // ahead of the palette's next render.
  for (const handler of changeHandlers) handler(next)
  // Every open and close starts with an empty query.
  usePaletteStore.setState((state) => ({
    open: next,
    query: "",
    opening: next ? state.opening + 1 : state.opening,
  }))
}

export function openPalette() {
  setPaletteOpen(true)
}

export function closePalette() {
  setPaletteOpen(false)
}

export function togglePalette() {
  setPaletteOpen(!usePaletteStore.getState().open)
}

export function setPaletteQuery(query: string) {
  usePaletteStore.setState({ query })
}

// Signing out closes the palette the usual way, so its change handlers run
// (a phone's Search history entry is stepped off) and the query empties. The
// opening count is kept: it must never repeat one an answer was kept for.
registerClientStateReset(closePalette)

export function usePaletteOpen(): boolean {
  return usePaletteStore((state) => state.open)
}

export function usePaletteQuery(): string {
  return usePaletteStore((state) => state.query)
}

export function usePaletteOpening(): number {
  return usePaletteStore((state) => state.opening)
}

/**
 * Runs `handler` each time the palette opens or closes, synchronously in the
 * event that did it, before the store changes and the palette renders it.
 * On opening, the palette forgets earlier search answers here.
 */
export function usePaletteOpenChange(handler: (open: boolean) => void) {
  // The latest handler, so it is registered once rather than every render.
  const latest = React.useRef(handler)
  React.useLayoutEffect(() => {
    latest.current = handler
  })
  React.useEffect(() => {
    const run = (next: boolean) => latest.current(next)
    changeHandlers.add(run)
    return () => {
      changeHandlers.delete(run)
    }
  }, [])
}
