/**
 * Moves focus `delta` rows through the row links in `list`, stopping at the
 * ends. With no row focused it starts from the end the move comes from.
 */
export function moveRowFocus(
  list: HTMLElement | null,
  selector: string,
  delta: number
) {
  const rows = Array.from(list?.querySelectorAll<HTMLElement>(selector) ?? [])
  const index = rows.findIndex((row) => row === document.activeElement)
  const start = delta > 0 ? 0 : rows.length - 1
  const next =
    index === -1 ? start : Math.max(0, Math.min(rows.length - 1, index + delta))
  rows[next]?.focus()
}
