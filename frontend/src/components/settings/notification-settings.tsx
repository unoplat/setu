import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"
import { AlertTriangleIcon, BellOffIcon, RotateCcwIcon } from "lucide-react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import { RelativeTime } from "@/components/relative-time"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappePost } from "@/lib/frappe-query"
import { usePushDevice } from "@/lib/push"
import {
  isIOS,
  type PushDevice,
  type PushState,
  type PushStatus,
} from "@/lib/push-device"

type Push = ReturnType<typeof usePushDevice>

/**
 * Settings → Notifications: push on this device, or why it cannot be, and
 * every device the user has it on. Each device is turned on by itself.
 */
export function NotificationSettings() {
  const push = usePushDevice()
  const { state, query } = push
  // Takes the keyboard's place when the button that was pressed goes away.
  const heading = React.useRef<HTMLHeadingElement>(null)
  const paused = state?.status === "paused"
  const wasPaused = React.useRef(paused)
  React.useEffect(() => {
    if (wasPaused.current && !paused) heading.current?.focus()
    wasPaused.current = paused
  }, [paused])

  return (
    <section className="grid gap-6">
      <div className="grid gap-1">
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-lg font-semibold tracking-tight outline-none"
        >
          Notifications
        </h2>
        <p className="text-sm text-muted-foreground">
          Get mentions, assignments, board alerts and snoozed notifications that
          return on your device, even when Envision is closed. Your Inbox keeps
          them all either way.
        </p>
      </div>

      {!state && query.error && !query.isFetching ? (
        <div className="flex items-center gap-3 rounded-lg border px-4 py-3.5">
          <p role="alert" className="grow text-sm text-destructive">
            {frappeErrorMessage(query.error)}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : !state || push.status === "checking" ? (
        <Skeleton className="h-20 w-full rounded-2xl" />
      ) : (
        <>
          {state.status === "paused" ? (
            <Paused canManage={state.can_manage} onReset={query.refetch} />
          ) : (
            <ThisDevice push={push} />
          )}
          <Devices push={push} devices={state.devices} />
        </>
      )}
    </section>
  )
}

/** The switch, or what stands in its way on this device. */
function ThisDevice({ push }: { push: Push }) {
  const labelId = React.useId()
  const helpId = React.useId()
  const { status, busy } = push
  const on = status === "on"

  if (status === "checking") return null
  if (status !== "on" && status !== "off") {
    return <Unavailable status={status} />
  }
  return (
    <div className="divide-y rounded-2xl border">
      <label className="flex min-h-14 items-center gap-4 px-4 py-3">
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span id={labelId} className="text-sm font-medium">
            Notifications on this device
          </span>
          <span id={helpId} className="text-compact text-muted-foreground">
            {on
              ? "On. Signing out turns them off here."
              : busy
                ? "Choose Allow if your browser asks."
                : "Off. Your browser may ask you to allow them."}
          </span>
        </span>
        <Switch
          checked={on}
          // Kept focusable while it works; a second press does nothing.
          readOnly={busy}
          aria-busy={busy}
          disabled={!on && !push.ready}
          aria-labelledby={labelId}
          aria-describedby={helpId}
          onCheckedChange={(checked) => {
            void (checked ? push.turnOn() : push.turnOff())
          }}
        />
      </label>
      {!on && push.workerFailed ? (
        <div className="flex items-center gap-3 px-4 py-3">
          <p role="alert" className="grow text-compact text-destructive">
            Envision couldn’t set up notifications in this browser.
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            onClick={push.retryWorker}
          >
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** Why this device cannot have push, and what to do about it. */
function Unavailable({
  status,
}: {
  status: Exclude<PushStatus, "on" | "off" | "checking">
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border px-4 py-3.5">
      <BellOffIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="grid min-w-0 gap-1">{unavailableHelp(status)}</div>
    </div>
  )
}

function unavailableHelp(
  status: Exclude<PushStatus, "on" | "off" | "checking">
) {
  const title = (text: string) => <p className="text-sm font-medium">{text}</p>
  const text = "text-compact text-muted-foreground"
  switch (status) {
    case "install":
      return (
        <>
          {title("Add Envision to your Home Screen first")}
          <p className={text}>
            iPhone and iPad only allow notifications from apps on the Home
            Screen (iOS 16.4 or later).
          </p>
          <ol className={`${text} list-decimal space-y-0.5 ps-5`}>
            <li>Open your browser’s Share menu.</li>
            <li>Choose Add to Home Screen, then Add.</li>
            <li>
              Open Envision from the Home Screen and come back to Settings →
              Notifications.
            </li>
          </ol>
        </>
      )
    case "denied":
      return (
        <>
          {title("Notifications are blocked on this device")}
          <p className={text}>
            {isIOS()
              ? "Open the Settings app, choose Notifications → Envision and allow them. Then come back here."
              : "Allow notifications for this site in your browser’s site settings, next to the address. Then come back here."}
          </p>
        </>
      )
    case "insecure":
      return (
        <>
          {title("Notifications need a secure address")}
          <p className={text}>
            Open Envision at an address that starts with https://. If there is
            none, ask whoever runs this site to add one.
          </p>
        </>
      )
    case "unsupported":
      return (
        <>
          {title("This browser can’t show notifications from Envision")}
          <p className={text}>
            {isIOS()
              ? "Update to iOS 16.4 or later, then open Envision from the Home Screen."
              : "Update it, leave private browsing, or use another browser."}
          </p>
        </>
      )
  }
}

/** A copied or restored site sends nothing until an administrator resets it. */
function Paused({
  canManage,
  onReset,
}: {
  canManage: boolean
  onReset: () => Promise<unknown>
}) {
  const [confirming, setConfirming] = React.useState(false)
  const button = React.useRef<HTMLButtonElement>(null)
  const reset = useFrappePost<{ message: PushState }>(
    "setu.api.push.reset_push"
  )
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border px-4 py-3.5"
    >
      <AlertTriangleIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="grid min-w-0 gap-1">
        <p className="text-sm font-medium">Notifications are paused</p>
        <p className="text-compact text-muted-foreground">
          This site looks like a copy or was restored from a backup, so Envision
          sends no notifications from it.{" "}
          {canManage
            ? "Reset them if people should get notifications from this site."
            : "An Envision Administrator can turn them back on."}
        </p>
        {canManage ? (
          <div className="pt-2">
            <Button
              ref={button}
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-11"
              onClick={() => setConfirming(true)}
            >
              <RotateCcwIcon />
              Reset notifications
            </Button>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        finalFocus={button}
        onConfirm={async () => {
          await reset.call({})
          await onReset()
          toast.success("Notifications work on this site again")
        }}
      >
        <ConfirmHeader
          tone="destructive"
          icon={<RotateCcwIcon />}
          title="Reset notifications?"
          description="This removes everyone’s devices from this site. People may need to turn notifications on again on each device."
        />
        <ConfirmFooter
          tone="destructive"
          label="Reset notifications"
          pendingLabel="Resetting…"
          ready
        />
      </ConfirmDialog>
    </div>
  )
}

function Devices({
  push,
  devices,
}: {
  push: Push
  devices: readonly PushDevice[]
}) {
  const headingId = React.useId()
  const list = React.useRef<HTMLDivElement>(null)
  const [removing, setRemoving] = React.useState<string | null>(null)

  async function remove(device: PushDevice) {
    setRemoving(device.name)
    try {
      if (device.name === push.device) await push.turnOff()
      else await push.api?.remove(device.name)
      // The row takes its button with it.
      list.current?.focus()
    } catch (failure) {
      toast.error(`${device.label} could not be removed`, {
        description: frappeErrorMessage(failure as FrappeError),
      })
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div
      ref={list}
      tabIndex={-1}
      role="group"
      aria-labelledby={headingId}
      className="grid gap-2 outline-none"
    >
      <h3
        id={headingId}
        className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        Your devices
      </h3>
      {devices.length ? (
        <ul className="divide-y rounded-2xl border">
          {devices.map((device) => (
            <li
              key={device.name}
              className="flex min-h-14 items-center gap-3 px-4 py-2"
            >
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                  <span className="truncate">{device.label}</span>
                  {device.name === push.device ? (
                    <Badge variant="secondary">This device</Badge>
                  ) : null}
                </span>
                {device.last_seen ? (
                  <span className="text-xs text-muted-foreground">
                    Last used <RelativeTime value={device.last_seen} />
                  </span>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 max-md:h-11"
                aria-label={`Remove ${device.label}`}
                disabled={removing !== null || push.busy}
                focusableWhenDisabled
                onClick={() => void remove(device)}
              >
                {removing === device.name ? "Removing…" : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-5 text-compact text-muted-foreground">
          No devices get notifications yet.
        </p>
      )}
    </div>
  )
}
