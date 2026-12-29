import { create } from "zustand"
import { z } from "zod"

/**
 * Web Push on this browser: its support, the service worker, the
 * subscription, and whom it belongs to. Nothing here knows React or TanStack
 * Query; lib/push.ts has the hooks and the server calls (PushApi).
 *
 * The browser keeps one subscription for Envision, whoever is signed in. The
 * marker in localStorage says which user turned it on here and which of the
 * server's devices it is, so another user of a shared browser never inherits
 * it. Notifications are only "on" once the server has accepted the
 * subscription, which is when the marker gets its device.
 */

const WORKER_URL = "/api/method/setu.api.push.service_worker"
const SCOPE = "/envision"
export const MARKER_KEY = "envision:push-device"

const ACTIVATION_TIMEOUT_MS = 15_000
const LOCK_TIMEOUT_MS = 10_000
const SIGN_OUT_TIMEOUT_MS = 2_000
/** How long the browser's question may stay open before a turn-on is over. */
const PENDING_MS = 5 * 60_000

export type PushStatus =
  /** Not looked at yet. */
  | "checking"
  /** Not served over HTTPS, which push needs. */
  | "insecure"
  | "unsupported"
  /** iPhone and iPad only have push in an app on the Home Screen. */
  | "install"
  /** The user, or a policy, blocked notifications for this site. */
  | "denied"
  | "off"
  | "on"

export interface PushState {
  /** Paused: this site is a copy, or its keys cannot be read. */
  status: "ready" | "paused"
  /** Raw base64url, as `applicationServerKey` takes it. */
  public_key: string | null
  can_manage: boolean
  devices: PushDevice[]
}

export interface PushDevice {
  name: string
  label: string
  /** ISO datetime with its offset. */
  last_seen: string | null
}

export interface PushRegistration {
  endpoint: string
  p256dh: string
  auth: string
  /** The site's key it was made for, which must still be the current one. */
  public_key: string
  /** The endpoint this one took over from. */
  replaces: string | null
}

/** The server's side, bound to one user by lib/push.ts. */
export interface PushApi {
  user: string
  /** Whether the session is still this user's: another tab may have signed in. */
  isCurrent: () => boolean
  state: () => Promise<PushState>
  /** Resolves to the device's name. */
  register: (registration: PushRegistration) => Promise<string>
  remove: (device: string) => Promise<void>
  release: (endpoint: string, auth: string) => Promise<void>
}

const markerSchema = z.object({
  user: z.string(),
  /** Null while it is being turned on, until the server has accepted it. */
  device: z.string().nullable(),
  endpoint: z.string().nullable(),
  /** When it was turned on (epoch ms). */
  since: z.number(),
})

type Marker = z.infer<typeof markerSchema>

// Stands in when the browser blocks storage; the next load then starts off.
let memoryMarker: Marker | null = null

function readMarker(): Marker | null {
  try {
    const saved = markerSchema.safeParse(
      JSON.parse(localStorage.getItem(MARKER_KEY) ?? "null")
    )
    if (saved.success) return saved.data
  } catch {
    // Blocked or malformed.
  }
  return memoryMarker
}

function writeMarker(marker: Marker | null) {
  memoryMarker = null
  try {
    if (marker) localStorage.setItem(MARKER_KEY, JSON.stringify(marker))
    else localStorage.removeItem(MARKER_KEY)
  } catch {
    memoryMarker = marker
  }
}

interface PushDeviceStore {
  /** Whose status this is. */
  user: string | null
  status: PushStatus
  /** The server's name for this device; null unless it is on. */
  device: string | null
  /** Turning on or off. */
  busy: boolean
}

const OFF_DUTY: PushDeviceStore = {
  user: null,
  status: "checking",
  device: null,
  busy: false,
}

export const usePushDeviceStore = create<PushDeviceStore>()(() => OFF_DUTY)

/** iPadOS calls itself a Mac; no Mac has a touch screen. */
export function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
}

/** What rules push out here, or null when the browser can do it. */
function unsupportedStatus(): PushStatus | null {
  if (!window.isSecureContext) return "insecure"
  if (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  ) {
    return null
  }
  const installed =
    (navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  return isIOS() && !installed ? "install" : "unsupported"
}

/**
 * Envision's own registration. `getRegistration` answers with whichever
 * worker covers the URL, which could be another app's on the same site.
 */
async function findRegistration() {
  const found = await navigator.serviceWorker.getRegistration(SCOPE)
  return found?.scope === new URL(SCOPE, window.location.origin).href
    ? found
    : null
}

async function currentSubscription() {
  const registration = await findRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

/**
 * Registers the worker and waits until it can take a subscription. Not
 * `navigator.serviceWorker.ready`, which never settles for a page outside the
 * scope.
 */
export async function preparePush(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(WORKER_URL, {
    scope: SCOPE,
    updateViaCache: "none",
  })
  if (registration.active) return registration
  const worker = registration.installing ?? registration.waiting
  if (!worker) throw new Error("The service worker did not start.")
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => settle(new Error("The service worker took too long to start.")),
      ACTIVATION_TIMEOUT_MS
    )
    const check = () => {
      if (worker.state === "activated") settle()
      else if (worker.state === "redundant") {
        settle(new Error("The service worker could not be installed."))
      }
    }
    function settle(failure?: Error) {
      clearTimeout(timer)
      worker?.removeEventListener("statechange", check)
      if (failure) reject(failure)
      else resolve()
    }
    worker.addEventListener("statechange", check)
    check()
  })
  return registration
}

function toBase64Url(buffer: ArrayBuffer | null) {
  const bytes = new Uint8Array(buffer ?? new ArrayBuffer(0))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")
}

function fromBase64Url(text: string) {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

/** Whether it was made for the site's key; one for another key gets nothing. */
function hasKey(subscription: PushSubscription, publicKey: string) {
  const key = subscription.options.applicationServerKey
  // Some browsers do not tell; those refuse a second subscribe() instead.
  return key === null || toBase64Url(key) === publicKey.replaceAll("=", "")
}

function subscribe(registration: ServiceWorkerRegistration, publicKey: string) {
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: fromBase64Url(publicKey),
  })
}

function details(subscription: PushSubscription) {
  return {
    endpoint: subscription.endpoint,
    p256dh: toBase64Url(subscription.getKey("p256dh")),
    auth: toBase64Url(subscription.getKey("auth")),
  }
}

/** Closes what is still shown; with `before`, only what was shown by then. */
export async function closeShownNotifications(before = Infinity) {
  if (unsupportedStatus()) return
  const registration = await findRegistration()
  const shown = (await registration?.getNotifications()) ?? []
  for (const notification of shown) {
    const { shownAt } = (notification.data ?? {}) as { shownAt?: number }
    if ((shownAt ?? 0) < before) notification.close()
  }
}

/** The unread count on the app's icon, where the browser has one. */
export async function showAppBadge(unread: number) {
  try {
    if (unread > 0) await navigator.setAppBadge?.(unread)
    else await navigator.clearAppBadge?.()
  } catch {
    // Not allowed here; the count is on the Inbox as well.
  }
}

/** Gives the subscription up, on the server and here. Never fails. */
async function letGo(subscription: PushSubscription, api: PushApi) {
  const { endpoint, auth } = details(subscription)
  await Promise.allSettled([
    api.release(endpoint, auth),
    // Enough by itself: the push service then refuses the endpoint, which
    // makes the server forget it.
    subscription.unsubscribe(),
  ])
}

// Moves on every sign-out, so a turn-on or sync it overtook does not put
// back what the sign-out took away.
let generation = 0

/** Reads the browser again; what is asked of the user never changes here. */
export async function refreshPushStatus(user: string) {
  let status = unsupportedStatus()
  let device: string | null = null
  const started = generation
  if (!status) {
    const marker = readMarker()
    const subscription = await currentSubscription().catch(() => null)
    const on =
      marker?.user === user &&
      marker.device !== null &&
      subscription?.endpoint === marker.endpoint
    // Not "default" as well: iOS reports that for an app that is allowed.
    if (Notification.permission === "denied") status = "denied"
    else status = on ? "on" : "off"
    if (status === "on") device = marker?.device ?? null
  }
  if (started !== generation) return
  usePushDeviceStore.setState({ user, status, device })
}

/**
 * Turns push on for the user. Call it straight from the click, with the
 * worker and the key at hand: Safari and Firefox only let `subscribe()` ask
 * while handling one, so nothing is awaited before it.
 */
export async function turnOnPush(
  registration: ServiceWorkerRegistration,
  publicKey: string,
  api: PushApi
): Promise<void> {
  const started = generation
  // Here, or in another tab, which only the session's cookie tells.
  const signedOut = () => started !== generation || !api.isCurrent()
  const previous = readMarker()
  // Written first, so another tab starting up meanwhile leaves the new
  // subscription alone.
  writeMarker({
    user: api.user,
    device: null,
    endpoint: null,
    since: Date.now(),
  })
  let subscription: PushSubscription | null = null
  usePushDeviceStore.setState({ busy: true })
  try {
    try {
      subscription = await subscribe(registration, publicKey)
    } catch (failure) {
      if (!isErrorNamed(failure, "InvalidStateError")) throw failure
      // One made for an earlier key is in the way.
      const old = await registration.pushManager.getSubscription()
      await old?.unsubscribe()
      subscription = await subscribe(registration, publicKey)
    }
    if (signedOut()) throw new Error("You signed out meanwhile.")
    const device = await api.register({
      ...details(subscription),
      public_key: publicKey,
      replaces: replacedEndpoint(previous, subscription, api.user),
    })
    if (signedOut()) throw new Error("You signed out meanwhile.")
    writeMarker({
      user: api.user,
      device,
      endpoint: subscription.endpoint,
      since: Date.now(),
    })
  } catch (failure) {
    // The server may have accepted it and only the answer been lost, so it is
    // released there as well.
    if (subscription) await letGo(subscription, api)
    // Another user's marker is not this one's to clear.
    if (readMarker()?.user === api.user) writeMarker(null)
    throw failure
  } finally {
    usePushDeviceStore.setState({ busy: false })
    await refreshPushStatus(api.user)
  }
}

function replacedEndpoint(
  marker: Marker | null,
  subscription: PushSubscription,
  user: string
) {
  return marker?.user === user && marker.endpoint !== subscription.endpoint
    ? marker.endpoint
    : null
}

/**
 * Turns push off here. Either half is enough to stop it, so only both failing
 * is a failure, and it is then still on.
 */
export async function turnOffPush(api: PushApi): Promise<void> {
  usePushDeviceStore.setState({ busy: true })
  try {
    const device = readMarker()?.device
    const subscription = await currentSubscription()
    const [local, server] = await Promise.allSettled([
      subscription ? subscription.unsubscribe() : Promise.resolve(true),
      device ? api.remove(device) : Promise.resolve(),
    ])
    const unsubscribed = local.status === "fulfilled" && local.value
    if (!unsubscribed && server.status === "rejected") throw server.reason
    writeMarker(null)
    await Promise.allSettled([closeShownNotifications(), showAppBadge(0)])
  } finally {
    usePushDeviceStore.setState({ busy: false })
    await refreshPushStatus(api.user)
  }
}

/**
 * Ends push on this device at sign-out. The server drops the device itself
 * (setu.push.devices.on_logout), so this only clears the browser. Best effort:
 * it never fails, and signing out waits two seconds for it at most.
 */
export async function endPushOnThisDevice(): Promise<void> {
  generation += 1
  writeMarker(null)
  usePushDeviceStore.setState(OFF_DUTY)
  const clear = async () => {
    await Promise.allSettled([
      showAppBadge(0),
      closeShownNotifications(),
      unsupportedStatus()
        ? null
        : currentSubscription().then((found) => found?.unsubscribe()),
    ])
  }
  await Promise.race([
    clear(),
    new Promise((resolve) => setTimeout(resolve, SIGN_OUT_TIMEOUT_MS)),
  ])
}

const syncs = new Map<string, Promise<void>>()

/**
 * Brings this device and the server in line when the app starts for a user:
 * renews the user's own device, and gives up a subscription someone else left
 * here. Never asks the user anything. Runs of the same user share one (React's
 * StrictMode starts two), and tabs take turns.
 */
export function syncPush(api: PushApi, hasAccess: boolean): Promise<void> {
  const running = syncs.get(api.user)
  if (running) return running
  const sync = (async () => {
    try {
      if (!unsupportedStatus()) {
        await takingTurns(() => reconcile(api, hasAccess))
      }
    } catch {
      // Offline, or the server refused: the next start tries again.
    } finally {
      syncs.delete(api.user)
      await refreshPushStatus(api.user)
    }
  })()
  syncs.set(api.user, sync)
  return sync
}

/**
 * One tab at a time, but never for long: a tab the phone has suspended can
 * hold the lock, and every step is safe to repeat.
 */
async function takingTurns(work: () => Promise<void>) {
  if (!("locks" in navigator)) return work()
  let started = false
  try {
    await navigator.locks.request(
      MARKER_KEY,
      { signal: AbortSignal.timeout(LOCK_TIMEOUT_MS) },
      () => {
        started = true
        return work()
      }
    )
  } catch (failure) {
    if (started) throw failure
    await work()
  }
}

async function reconcile(api: PushApi, hasAccess: boolean) {
  const started = generation
  const stale = () => started !== generation || !api.isCurrent()
  if (stale()) return
  const marker = readMarker()
  let subscription = await currentSubscription()

  if (marker?.user !== api.user) {
    // Someone else's, or nobody's. Looked at again, as another tab may be
    // turning it on for this user right now.
    if (stale() || readMarker()?.user === api.user) return
    if (marker) writeMarker(null)
    if (subscription) await letGo(subscription, api)
    if (marker || subscription) {
      await Promise.allSettled([closeShownNotifications(), showAppBadge(0)])
    }
    return
  }

  // The server sends nothing to a user without access, and refuses the rest.
  if (!hasAccess) return
  if (!subscription && marker.device === null) {
    // Being turned on in another tab, unless that was a while ago.
    if (Date.now() - marker.since > PENDING_MS) writeMarker(null)
    return
  }

  /** Off for good, until the user turns it on again. */
  const stop = async () => {
    if (stale()) return
    writeMarker(null)
    await Promise.allSettled([
      subscription?.unsubscribe(),
      marker.device ? api.remove(marker.device) : null,
      closeShownNotifications(),
      showAppBadge(0),
    ])
  }

  if (Notification.permission === "denied") return stop()

  const { status, public_key, devices } = await api.state()
  if (status === "paused" || !public_key || stale()) return

  if (subscription && hasKey(subscription, public_key)) {
    // Removed from another device, or by a sign-out elsewhere: not to be
    // brought back by opening the app. A changed key or endpoint is no such
    // sign, as the server drops the old device by itself then.
    const removed =
      marker.device !== null &&
      marker.endpoint === subscription.endpoint &&
      !devices.some((device) => device.name === marker.device)
    if (removed) return stop()
  } else if (subscription) {
    await subscription.unsubscribe()
    subscription = null
  }

  const registration = await preparePush()
  if (!subscription) {
    // Without a click this only works where it is already allowed, and not in
    // every browser even then. One try; the user can turn it on again.
    if (Notification.permission !== "granted" || stale()) return stop()
    try {
      subscription = await subscribe(registration, public_key)
    } catch {
      return stop()
    }
  }
  if (stale()) return
  const device = await api.register({
    ...details(subscription),
    public_key,
    replaces: replacedEndpoint(marker, subscription, api.user),
  })
  if (stale() || readMarker()?.user !== api.user) return
  writeMarker({ ...marker, device, endpoint: subscription.endpoint })
}

function isErrorNamed(failure: unknown, name: string) {
  return failure instanceof DOMException && failure.name === name
}
