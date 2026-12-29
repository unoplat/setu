import { Link } from "@tanstack/react-router"
import { ArrowRightIcon } from "lucide-react"

import { DiffCounts, PullStateIcon } from "@/components/github/github-parts"
import { RelativeTime } from "@/components/relative-time"
import { Badge } from "@/components/ui/badge"
import {
  PULL_STATUSES,
  pullStatus,
  pullStatusLabel,
  type PullFilters,
  type PullSummary,
} from "@/lib/pulls"
import { cn } from "@/lib/utils"
import { LoginAvatar } from "./pull-parts"

const SHOWN_LABELS = 3

/** One open pull request (Paper: PR · 9 and 14a). The whole row opens it. */
export function PullRow({
  project,
  pull,
  viewer,
  filters,
}: {
  project: string
  pull: PullSummary
  viewer: string
  /** Kept in the page's address, so its way back is this same list. */
  filters: PullFilters
}) {
  const status = pullStatus(pull, viewer)
  const moreLabels = pull.labels.length - SHOWN_LABELS
  return (
    <li className="relative flex min-w-0 gap-3 py-3.5 hover:bg-muted/50 has-[a:focus-visible]:bg-muted has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring lg:gap-4">
      <PullStateIcon state={pull.draft ? "draft" : "open"} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/projects/$name/pulls/$number"
              params={{ name: project, number: String(pull.number) }}
              search={filters}
              data-pull={pull.number}
              className="min-w-0 text-sm font-medium wrap-anywhere outline-none after:absolute after:inset-0 lg:flex lg:gap-1"
            >
              <span className="lg:truncate">{pull.title}</span>{" "}
              <span className="shrink-0 font-normal text-muted-foreground">
                #{pull.number}
              </span>
            </Link>
            <span className="flex max-w-1/2 shrink-0 items-center gap-1.5 max-xl:hidden">
              {pull.labels.slice(0, SHOWN_LABELS).map((label) => (
                <Badge
                  key={label}
                  variant="secondary"
                  className="max-w-40 shrink"
                >
                  <span className="truncate">{label}</span>
                </Badge>
              ))}
              {moreLabels > 0 ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  +{moreLabels}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-2 text-compact text-muted-foreground max-lg:hidden">
            <LoginAvatar login={pull.author} />
            <span className="truncate">{pull.author}</span>
            <code className="truncate text-xs">{pull.head}</code>
            <ArrowRightIcon aria-label="into" className="size-3 shrink-0" />
            <code className="max-w-40 truncate text-xs">{pull.base}</code>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-2 text-compact max-lg:flex-wrap max-lg:gap-y-1 lg:gap-4">
          <span
            className={cn(
              "max-w-full shrink-0 truncate font-medium empty:hidden lg:w-44 lg:empty:block",
              status && PULL_STATUSES[status].tone
            )}
          >
            {status ? pullStatusLabel(status, pull) : null}
          </span>
          <span className="truncate text-muted-foreground lg:hidden">
            {pull.author}
          </span>
          <DiffCounts
            additions={pull.additions}
            deletions={pull.deletions}
            className="justify-end max-lg:order-last max-lg:ms-auto lg:w-28"
          />
          <span className="shrink-0 text-end text-muted-foreground lg:w-28">
            <RelativeTime value={pull.updated_at} />
          </span>
        </div>
      </div>
    </li>
  )
}
