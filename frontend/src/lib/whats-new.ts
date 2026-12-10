import { useFrappeGetQuery } from "@/lib/frappe-query"
import { queryKeys } from "@/lib/query-keys"

export type ReleaseItemKind = "new" | "fix" | "improved"

export interface ReleaseItem {
  kind: ReleaseItemKind
  scope: string | null
  text: string
}

/** `installed`: what this site runs; `available`: newer than this site. */
export type ReleaseState = "installed" | "available" | "older"

export interface Release {
  version: string
  date: string | null
  url: string | null
  state: ReleaseState
  /** At most ten; the rest are counted here and read on GitHub. */
  items: ReleaseItem[]
  more_items: number
}

export interface WhatsNew {
  installed_version: string
  /** A dev pre-release site sees only dev pre-releases; stable only stable. */
  channel: "stable" | "dev"
  latest_version: string | null
  update_available: boolean
  /** False when GitHub couldn't be reached: only the bundled notes show. */
  checked_github: boolean
  releases_url: string
  /** Older releases exist that only GitHub lists. */
  more_on_github: boolean
  /** Every newer release, then the last five this site has. */
  releases: Release[]
}

const HOUR = 60 * 60 * 1000

/**
 * Release notes for the What's new dialog. Newer releases come from GitHub's
 * public Releases (no token, so the GitHub integration need not be set up);
 * the server caches them, so this asks it at most hourly.
 */
export function useWhatsNew() {
  return useFrappeGetQuery<{ message: WhatsNew }>(
    "setu.api.release.get_whats_new",
    undefined,
    queryKeys.whatsNew,
    { staleTime: HOUR, refetchOnWindowFocus: false, retry: false }
  )
}
