import * as React from "react"
import { format, parseISO } from "date-fns"
import { DownloadIcon, ExternalLinkIcon, XIcon } from "lucide-react"

import {
  CreateDialogContent,
  PanelCloseButton,
  PanelTitle,
} from "@/components/app-ui/editor-panel"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsEnvisionAdmin } from "@/lib/access"
import { cn } from "@/lib/utils"
import {
  useWhatsNew,
  type Release,
  type ReleaseItemKind,
  type WhatsNew,
} from "@/lib/whats-new"

import {
  closeWhatsNew,
  markWhatsNewSeen,
  openWhatsNew,
  useWhatsNewOpen,
} from "./store"
import { newestRelevant } from "./use-whats-new-badge"

/**
 * What's new dialog (Paper: whats new, 02 / 03). Mounted once in the app
 * shell; opened from the user menu and the ⌘K palette.
 */
export function WhatsNewDialog() {
  const open = useWhatsNewOpen()
  const { data, isLoading } = useWhatsNew()
  const info = data?.message

  // Opening the dialog clears the unread dot.
  React.useEffect(() => {
    if (!open || !info) return
    const newest = newestRelevant(info)
    if (newest) markWhatsNewSeen(newest)
  }, [open, info])

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? openWhatsNew() : closeWhatsNew())}
    >
      <CreateDialogContent className="flex max-h-[min(720px,calc(100dvh-3rem))] flex-col overflow-hidden p-0">
        <div className="flex flex-col gap-2 px-6 pt-6 pb-5">
          <div className="flex items-center justify-between gap-4">
            <PanelTitle surface="dialog" className="text-dialog">
              What’s new
            </PanelTitle>
            <DialogClose render={<PanelCloseButton />}>
              <XIcon />
              <span className="sr-only">Close</span>
            </DialogClose>
          </div>
          <DialogDescription>
            {info ? (
              info.update_available ? (
                <>
                  You’re on Envision {info.installed_version}
                  {info.channel === "dev" ? " (development build)" : ""}. Here’s
                  what changed since then.
                </>
              ) : (
                <>
                  You’re on the latest{" "}
                  {info.channel === "dev" ? "development build" : "version"},
                  Envision {info.installed_version}.
                </>
              )
            ) : (
              "Recent changes to Envision."
            )}
          </DialogDescription>
        </div>

        {info?.update_available && info.latest_version ? (
          <UpdateBanner info={info} />
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto border-t border-border px-6 pt-5 pb-6">
          {isLoading ? (
            <ReleaseSkeleton />
          ) : info && info.releases.length > 0 ? (
            <>
              <ol className="flex flex-col">
                {info.releases.map((release, index) => (
                  <ReleaseSection
                    key={release.version}
                    release={release}
                    divided={index > 0}
                  />
                ))}
              </ol>
              {info.more_on_github ? (
                <a
                  href={info.releases_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-6 flex items-center justify-center gap-1.5 border-t border-dashed border-border pt-5 text-compact font-medium text-muted-foreground hover:text-foreground"
                >
                  See all releases on GitHub
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {info?.channel === "dev" && !info.checked_github
                ? "Development build notes come from GitHub, which can’t be reached right now."
                : "Release notes aren’t available right now."}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
          <DialogClose render={<Button variant="outline" size="lg" />}>
            Close
          </DialogClose>
          <Button
            size="lg"
            render={
              <a
                href={
                  info?.releases_url ??
                  "https://github.com/unoplat/setu/releases"
                }
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            View on GitHub
            <ExternalLinkIcon className="size-4" />
          </Button>
        </div>
      </CreateDialogContent>
    </Dialog>
  )
}

function UpdateBanner({ info }: { info: WhatsNew }) {
  const isAdmin = useIsEnvisionAdmin()
  return (
    <div className="px-6 pb-5">
      <div className="flex flex-col gap-3 rounded-xl border border-sidebar-primary/30 bg-sidebar-primary/8 p-4">
        <div className="flex items-center gap-2.5">
          <DownloadIcon className="size-4.5 shrink-0 text-sidebar-primary" />
          <p className="flex-1 text-sm font-semibold">
            Envision {info.latest_version} is available
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <span>{info.installed_version}</span>
            <span aria-hidden="true">→</span>
            <span className="sr-only">to</span>
            <span className="font-medium text-sidebar-primary">
              {info.latest_version}
            </span>
          </p>
        </div>
        <p className="ps-7 text-compact leading-5 text-muted-foreground">
          {isAdmin
            ? "Update this site from bench or Frappe Cloud to get the changes below."
            : "Ask your administrator to update this site to get the changes below."}
        </p>
      </div>
    </div>
  )
}

const KIND_LABEL: Record<ReleaseItemKind, string> = {
  new: "New",
  fix: "Fix",
  improved: "Faster",
}

function ReleaseSection({
  release,
  divided,
}: {
  release: Release
  divided: boolean
}) {
  return (
    <li
      className={cn(
        "flex flex-col gap-3",
        divided && "mt-6 border-t border-dashed border-border pt-6"
      )}
    >
      <div className="flex items-baseline gap-2.5">
        <h3 className="text-base font-semibold tabular-nums">
          {release.version}
        </h3>
        {release.date ? (
          <time
            dateTime={release.date}
            className="text-xs text-muted-foreground"
          >
            {format(parseISO(release.date), "MMM d, yyyy")}
          </time>
        ) : null}
        <span className="flex-1" />
        {release.state === "available" ? (
          <span className="text-meta font-medium text-sidebar-primary">
            Not on this site yet
          </span>
        ) : release.state === "installed" ? (
          <span className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
            <span className="size-1.5 rounded-full bg-success" />
            Installed
          </span>
        ) : null}
      </div>
      {release.items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {release.items.map((item, index) => (
            <li key={index} className="flex items-start gap-2.5">
              <span className="flex w-11 shrink-0 pt-0.5">
                <span
                  className={cn(
                    "rounded-full px-2 text-meta leading-4 font-medium",
                    item.kind === "new"
                      ? "bg-sidebar-primary/10 text-sidebar-primary"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {KIND_LABEL[item.kind]}
                </span>
              </span>
              <span className="flex-1 text-sm">{item.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Maintenance release.</p>
      )}
      {release.more_items > 0 && release.url ? (
        <a
          href={release.url}
          target="_blank"
          rel="noreferrer"
          className="ps-13.5 text-compact text-muted-foreground hover:text-foreground"
        >
          +{release.more_items} more in the {release.version} notes
        </a>
      ) : null}
    </li>
  )
}

function ReleaseSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-5 w-5/6" />
      <Skeleton className="h-5 w-2/3" />
    </div>
  )
}
