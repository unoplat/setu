import type { ReactNode } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { onTestFinished } from "vite-plus/test"

export function mount(content: ReactNode) {
  const host = document.createElement("div")
  document.body.appendChild(host)
  const root = createRoot(host)
  onTestFinished(() => {
    root.unmount()
    host.remove()
  })
  const render = (node: ReactNode) => flushSync(() => root.render(node))
  render(content)
  return { host, render }
}
