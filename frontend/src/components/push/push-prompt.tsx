import { useState } from "react"
import { BellRingIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { usePushDevice } from "@/lib/push"

const DISMISSED_KEY = "envision:push-prompt-dismissed"

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) !== null
  } catch {
    // Blocked storage could not remember a "no", so it never asks.
    return true
  }
}

/**
 * The Inbox's one quiet offer to turn push on for this device. Shown only
 * where one click can do it: supported, off, not blocked, and not dismissed
 * here before. Settings → Notifications has everything else.
 */
export function PushPrompt({
  onClosed,
}: {
  /** Once it has gone, and the keyboard's place with it. */
  onClosed: () => void
}) {
  const [dismissed, setDismissed] = useState(wasDismissed)
  const push = usePushDevice(dismissed ? "never" : "while-off")
  // Kept while the browser asks.
  if (dismissed || push.status !== "off" || !push.ready) return null

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, "1")
    } catch {
      // Dismissed until the next load, then.
    }
    setDismissed(true)
    onClosed()
  }

  return (
    <section
      aria-label="Turn on notifications"
      className="flex items-center gap-3 rounded-2xl border px-4 py-3 max-md:pe-2"
    >
      <BellRingIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground max-md:hidden"
      />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-sm font-medium">Get notified on this device</p>
        <p className="text-compact text-muted-foreground">
          Mentions and assignments reach you even when Envision is closed.
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0 max-md:h-11"
        disabled={push.busy}
        focusableWhenDisabled
        onClick={() => {
          void push.turnOn().then((on) => {
            // Blocked for good takes the prompt away as well.
            if (on || Notification.permission === "denied") onClosed()
          })
        }}
      >
        {push.busy ? "Turning on…" : "Turn on"}
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="shrink-0 max-md:size-11"
        aria-label="Dismiss"
        onClick={dismiss}
      >
        <XIcon />
      </Button>
    </section>
  )
}
