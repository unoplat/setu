import { useWhatsNew, type WhatsNew } from "@/lib/whats-new"

import { useWhatsNewSeenVersion } from "./store"

/**
 * What the sidebar's user menu shows: an Update pill while a newer release
 * exists, and an unread dot until the person opens What's new after a
 * release they haven't seen.
 */
export function useWhatsNewBadge() {
  const { data } = useWhatsNew()
  const seen = useWhatsNewSeenVersion()
  const info = data?.message
  const newest = info ? newestRelevant(info) : null
  return {
    updateAvailable: info?.update_available ?? false,
    unread: Boolean(newest && newest !== seen),
    installedVersion: info?.installed_version ?? null,
  }
}

/** The release that marks "seen": the newest one, or what this site runs. */
export function newestRelevant(info: WhatsNew): string | null {
  return info.releases[0]?.version ?? null
}
