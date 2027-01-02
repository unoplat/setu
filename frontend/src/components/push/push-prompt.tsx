import { useEffect, useSyncExternalStore } from "react"
import { useMatchRoute } from "@tanstack/react-router"
import { BellRingIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { usePushDevice } from "@/lib/push"

const DISMISSED_KEY = "envision:push-prompt-dismissed"

let dismissedInMemory = false

function wasDismissed() {
  if (dismissedInMemory) return true
  try {
    return localStorage.getItem(DISMISSED_KEY) !== null
  } catch {
    // Blocked storage could not remember a "no", so it never asks.
    return true
  }
}

function subscribe(onChange: () => void) {
  // Native storage events only reach other tabs.
  window.addEventListener("storage", onChange)
  window.addEventListener(DISMISSED_KEY, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(DISMISSED_KEY, onChange)
  }
}

function rememberChoice() {
  try {
    localStorage.setItem(DISMISSED_KEY, "1")
  } catch {
    // Storage may be readable but full. Keep the choice for this page.
    dismissedInMemory = true
  }
  window.dispatchEvent(new Event(DISMISSED_KEY))
}

/** One offer per browser, wherever the user enters the app. Only a click
 * can start a subscription. Settings remains available after dismissal. */
export function PushPrompt({ onClosed }: { onClosed: () => void }) {
  const dismissed = useSyncExternalStore(subscribe, wasDismissed)
  const inSettings = useMatchRoute()({
    to: "/settings",
    search: { tab: "notifications" },
  })
  const hidden = dismissed || Boolean(inSettings)
  const push = usePushDevice(hidden ? "never" : "prompt")

  useEffect(() => {
    // Once enabled (even from Settings), turning it off isn't an invitation
    // to ask again. A browser-level block is also a choice.
    if (!dismissed && (push.status === "on" || push.status === "denied")) {
      rememberChoice()
    }
  }, [dismissed, push.status])

  const install = push.status === "install"
  if (hidden || push.state?.status !== "ready") return null
  if (!install && (push.status !== "off" || !push.ready)) return null

  return (
    <section
      data-slot="push-prompt"
      aria-label="Turn on notifications"
      className="flex shrink-0 items-center gap-3 border-b bg-muted/50 px-4 py-2 max-md:gap-1 max-md:pe-1"
    >
      <BellRingIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground max-md:hidden"
      />
      <p className="min-w-0 flex-1 text-sm max-md:text-compact">
        {install
          ? "For notifications, tap Share, choose Add to Home Screen, then open Envision from there."
          : push.busy
            ? "Choose Allow if your browser asks."
            : "Get notified about mentions and task assignments."}
      </p>
      {!install && (
        <Button
          type="button"
          size="sm"
          className="max-md:h-11"
          disabled={push.busy}
          focusableWhenDisabled
          onClick={() => {
            void push.turnOn().then((on) => {
              if (on || Notification.permission === "denied") onClosed()
            })
          }}
        >
          {push.busy ? "Turning on…" : "Turn on"}
        </Button>
      )}
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="max-md:size-11"
        aria-label="Dismiss notification prompt"
        disabled={push.busy}
        onClick={() => {
          rememberChoice()
          onClosed()
        }}
      >
        <XIcon />
      </Button>
    </section>
  )
}
