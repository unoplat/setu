import { useCallback, useEffect, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import type { FrappeError } from "frappe-react-sdk"
import { toast } from "sonner"

import { useCurrentUser, userIdCookie } from "@/lib/auth"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappe, useFrappeGetQuery } from "@/lib/frappe-query"
import { useInboxCounts } from "@/lib/inbox"
import {
  closeShownNotifications,
  MARKER_KEY,
  preparePush,
  refreshPushStatus,
  showAppBadge,
  syncPush,
  turnOffPush,
  turnOnPush,
  usePushDeviceStore,
  type PushApi,
  type PushState,
  type PushStatus,
} from "@/lib/push-device"
import { queryKeys } from "@/lib/query-keys"

/**
 * Push notifications in the app: the server calls (setu/api/push.py), this
 * device's switch, and what runs on every page (PushBridge). The browser's
 * side is in lib/push-device.ts.
 */

const STATE_METHOD = "setu.api.push.get_state"

type StateResponse = { message: PushState }

/** The site's push state and the user's devices. */
export function usePushState(user: string | null, enabled = true) {
  return useFrappeGetQuery<StateResponse>(
    STATE_METHOD,
    undefined,
    queryKeys.push.state(user ?? ""),
    { enabled: enabled && user !== null }
  )
}

/** The server calls for `user`, which keep the cached devices in step. */
export function usePushApi(user: string | null): PushApi | null {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  return useMemo(() => {
    if (user === null) return null
    const queryKey = queryKeys.push.state(user)
    const updateDevices = async (
      change: (devices: PushState["devices"]) => PushState["devices"]
    ) => {
      // One under way could land over the change.
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<StateResponse>(
        queryKey,
        (current) =>
          current && {
            message: {
              ...current.message,
              devices: change(current.message.devices),
            },
          }
      )
      void queryClient.invalidateQueries({ queryKey })
    }
    return {
      user,
      isCurrent: () => userIdCookie() === user,
      state: () =>
        queryClient
          .fetchQuery({
            queryKey,
            queryFn: () => call.get<StateResponse>(STATE_METHOD),
            staleTime: 0,
          })
          .then((response) => response.message),
      register: async (registration) => {
        const { message } = await call.post<{ message: { device: string } }>(
          "setu.api.push.register_device",
          { ...registration }
        )
        const name = message.device
        await updateDevices((devices) =>
          devices.some((device) => device.name === name)
            ? devices
            : [
                {
                  name,
                  label: "This device",
                  last_seen: new Date().toISOString(),
                },
                ...devices,
              ]
        )
        return name
      },
      remove: async (device) => {
        await call.post("setu.api.push.remove_device", { device })
        await updateDevices((devices) =>
          devices.filter((entry) => entry.name !== device)
        )
      },
      release: async (endpoint, auth) => {
        await call.post("setu.api.push.release_device", { endpoint, auth })
      },
    }
  }, [call, queryClient, user])
}

/** This device's push status for the user; read again whenever it may change. */
function usePushStatus(user: string | null) {
  const { user: owner, status, device, busy } = usePushDeviceStore()
  const known = owner !== null && owner === user
  useEffect(() => {
    if (user === null) return
    const refresh = () => void refreshPushStatus(user)
    // Coming back from the browser's site settings, or another tab's switch.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === MARKER_KEY || event.key === null) refresh()
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", refresh)
    window.addEventListener("storage", onStorage)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", refresh)
      window.removeEventListener("storage", onStorage)
    }
  }, [user])
  return {
    status: known ? status : ("checking" satisfies PushStatus),
    device: known ? device : null,
    busy,
  }
}

/**
 * This device's switch, for Settings and the app-wide prompt. While push is off
 * the worker is made ready ahead of the click, which `turnOn` needs
 * (turnOnPush). `watch` says when the server is asked at all: a prompt has
 * nothing to ask once push is on, cannot be, or the prompt was dismissed.
 */
export function usePushDevice(watch: "always" | "prompt" | "never" = "always") {
  const { currentUser } = useCurrentUser()
  const api = usePushApi(currentUser)
  const local = usePushStatus(currentUser)
  const watching =
    watch === "always" ||
    (watch === "prompt" &&
      (local.status === "off" || local.status === "install"))
  const query = usePushState(currentUser, watching)
  const state = query.data?.message
  const [worker, setWorker] = useState<ServiceWorkerRegistration | null>(null)
  const [workerFailed, setWorkerFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // On only while the server has it too: it may have been removed from
  // another device, which the sync then follows here.
  const listed =
    !state ||
    state.status === "paused" ||
    state.devices.some((device) => device.name === local.device)
  const dropped = local.status === "on" && !listed
  const status: PushStatus = dropped ? "off" : local.status
  useEffect(() => {
    if (dropped && api && !local.busy) void syncPush(api, true)
  }, [dropped, api, local.busy])

  const wanted = watching && status === "off" && state?.status === "ready"
  useEffect(() => {
    if (!wanted || worker) return
    let current = true
    preparePush().then(
      (registration) => {
        if (current) setWorker(registration)
      },
      () => {
        if (current) setWorkerFailed(true)
      }
    )
    return () => {
      current = false
    }
  }, [wanted, worker, attempt])

  const publicKey = state?.public_key ?? null
  const ready = worker !== null && publicKey !== null && !dropped

  /** Resolves to whether it is on; says why when it is not. */
  const turnOn = async () => {
    if (!api || !worker || !publicKey || local.busy) return false
    try {
      await turnOnPush(worker, publicKey, api)
      toast.success("Notifications are on for this device")
      return true
    } catch (failure) {
      reportTurnOnFailure(failure)
      void query.refetch()
      return false
    }
  }
  const turnOff = async () => {
    if (!api || local.busy) return
    try {
      await turnOffPush(api)
    } catch (failure) {
      toast.error("Notifications could not be turned off", {
        description: pushErrorMessage(failure),
      })
    }
  }

  return {
    api,
    query,
    state,
    status,
    device: status === "on" ? local.device : null,
    busy: local.busy,
    /** Whether turnOn can ask the browser straight away. */
    ready,
    workerFailed,
    retryWorker: useCallback(() => {
      setWorkerFailed(false)
      setAttempt((count) => count + 1)
    }, []),
    turnOn,
    turnOff,
  }
}

function reportTurnOnFailure(failure: unknown) {
  if (failure instanceof DOMException && failure.name === "NotAllowedError") {
    // Blocked: Settings then says how to allow it. Otherwise the question was
    // closed without an answer.
    toast.error("Notifications weren’t allowed", {
      description:
        Notification.permission === "denied"
          ? "They are blocked for Envision in this browser. Settings → Notifications says how to allow them."
          : "Turn them on again and choose Allow when your browser asks.",
    })
    return
  }
  toast.error("Notifications could not be turned on", {
    description: pushErrorMessage(failure),
  })
}

function pushErrorMessage(failure: unknown) {
  if (failure instanceof DOMException) {
    return "Your browser couldn’t reach its notification service. Check your connection and your browser’s privacy settings, then try again."
  }
  return frappeErrorMessage(failure as FrappeError)
}

/** Syncs this device when the app starts, and again when the user changes. */
export function usePushSync(user: string, hasAccess: boolean) {
  const api = usePushApi(user)
  useEffect(() => {
    if (api) void syncPush(api, hasAccess)
  }, [api, hasAccess])
}

const BASE_PATH = "/envision"

/** `value` as a path of this app; null for anything else. */
function appPath(value: unknown): string | null {
  if (typeof value !== "string") return null
  let url: URL
  try {
    // Not URL.canParse: Safari 16.4 has push but not that.
    url = new URL(value, window.location.origin)
  } catch {
    return null
  }
  const inApp =
    url.origin === window.location.origin &&
    (url.pathname === BASE_PATH || url.pathname.startsWith(`${BASE_PATH}/`))
  return inApp ? url.pathname + url.search + url.hash : null
}

/**
 * Opens what a clicked notification is about, when the worker
 * (setu/push/service_worker.js) asks this page to. Through the router, like
 * any link: a page that asks about unsaved edits still can, and one that does
 * not loses them as it would to a link. Answered before navigating, as that
 * question can stay open for long.
 */
export function usePushNavigation(openPath: (path: string) => void) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    const onMessage = (event: MessageEvent) => {
      const message = event.data as {
        type?: unknown
        url?: unknown
        expires?: unknown
      } | null
      if (message?.type !== "envision:navigate") return
      const path = appPath(message.url)
      // Too late: the worker has given up on this page and opened it itself.
      const expired =
        typeof message.expires !== "number" || Date.now() > message.expires
      if (!path || expired) return
      event.ports[0]?.postMessage({ ok: true })
      openPath(path)
    }
    navigator.serviceWorker.addEventListener("message", onMessage)
    return () =>
      navigator.serviceWorker.removeEventListener("message", onMessage)
  }, [openPath])
}

/** What was shown just before a count arrived may not be in it yet. */
const COUNT_SLACK_MS = 2_000

/**
 * Keeps the app icon's count at the Inbox's while push is on here, and clears
 * the notifications still shown once nothing is unread. Runs on every count
 * that arrives, changed or not: the worker sets the badge too, while the page
 * is suspended.
 */
export function usePushBadge(user: string) {
  const on = usePushDeviceStore(
    (state) => state.user === user && state.status === "on"
  )
  const { data, dataUpdatedAt } = useInboxCounts()
  const unread = data?.message.unread
  useEffect(() => {
    if (!on || unread === undefined) return
    void showAppBadge(unread)
    if (unread === 0) {
      closeShownNotifications(dataUpdatedAt - COUNT_SLACK_MS).catch(() => {})
    }
  }, [on, unread, dataUpdatedAt])
}
