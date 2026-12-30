import { usePushBadge, usePushNavigation, usePushSync } from "@/lib/push"

/**
 * Push on every page, without anything to see: this device kept in line with
 * the server, clicked notifications opened, and the app icon's count. Mounted
 * once beside the router for whoever is signed in; without Envision access it
 * only gives up what an earlier user left on this browser.
 */
export function PushBridge({
  user,
  hasAccess,
  openPath,
}: {
  user: string
  hasAccess: boolean
  /** Goes to a path under /envision. Must be stable. */
  openPath: (path: string) => void
}) {
  usePushSync(user, hasAccess)
  return hasAccess ? <InAppPush user={user} openPath={openPath} /> : null
}

function InAppPush({
  user,
  openPath,
}: {
  user: string
  openPath: (path: string) => void
}) {
  usePushNavigation(openPath)
  usePushBadge(user)
  return null
}
