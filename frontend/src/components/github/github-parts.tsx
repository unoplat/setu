import {
  differenceInSeconds,
  format,
  formatDistanceToNowStrict,
} from "date-fns"
import {
  AtSignIcon,
  CheckIcon,
  CircleAlertIcon,
  ExternalLinkIcon,
  GlobeIcon,
  Loader2Icon,
  LockIcon,
} from "lucide-react"

import { StatusBadge } from "@/components/app-ui/status-badge"
import {
  parseFrappeDateTime,
  visibilityLabel,
  type TaskPull,
} from "@/lib/github"
import { cn } from "@/lib/utils"
import { PULL_STATES } from "./pull-states"

// The pieces every GitHub screen repeats: where something goes, who can
// read it there, and when it last happened.

/** A repository's name, opening it on GitHub when its address is known. */
export function RepositoryLink({
  fullName,
  url,
  fallback,
  className,
}: {
  fullName: string | null | undefined
  url: string | null | undefined
  /** Shown when the app no longer lists the repository. */
  fallback: string
  className?: string
}) {
  if (!fullName) {
    return (
      <span className={cn("text-muted-foreground", className)}>{fallback}</span>
    )
  }
  if (!url)
    return <span className={cn("break-all", className)}>{fullName}</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-1 break-all underline-offset-4 hover:underline",
        className
      )}
    >
      {fullName}
      <ExternalLinkIcon aria-hidden="true" className="size-3 shrink-0" />
      <span className="sr-only">(opens GitHub)</span>
    </a>
  )
}

/** Private, Public, or unknown, which publication warnings treat as public. */
export function VisibilityBadge({
  isPrivate,
}: {
  isPrivate: boolean | null | undefined
}) {
  return (
    <StatusBadge
      className={cn(
        isPrivate !== true && "border-destructive/40 text-destructive"
      )}
    >
      {isPrivate === true ? (
        <LockIcon aria-hidden="true" className="size-3" />
      ) : (
        <GlobeIcon aria-hidden="true" className="size-3" />
      )}
      {visibilityLabel(isPrivate)}
    </StatusBadge>
  )
}

export function PullStateIcon({
  state,
  className,
}: {
  state: TaskPull["state"]
  className?: string
}) {
  const { icon: Icon, tone } = PULL_STATES[state]
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4 shrink-0", tone, className)}
    />
  )
}

const CHECKS = {
  success: { label: "Checks passed", icon: CheckIcon, tone: "text-success" },
  failure: {
    label: "Checks failed",
    icon: CircleAlertIcon,
    tone: "text-destructive",
  },
  pending: {
    label: "Checks running",
    icon: Loader2Icon,
    tone: "text-muted-foreground",
  },
}

/** GitHub's combined verdict on a pull request's head; nothing without checks. */
export function PullChecks({
  checks,
  className,
}: {
  checks: TaskPull["checks"]
  className?: string
}) {
  if (!checks) return null
  const { label, icon: Icon, tone } = CHECKS[checks]
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-xs", tone, className)}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "size-3 shrink-0",
          checks === "pending" && "animate-spin"
        )}
      />
      {label}
    </span>
  )
}

/** Lines added and removed. */
export function DiffCounts({
  additions,
  deletions,
  className,
}: {
  additions: number
  deletions: number
  className?: string
}) {
  return (
    <span className={cn("flex shrink-0 gap-2 font-mono text-xs", className)}>
      <span className="text-success">+{additions}</span>
      <span className="text-destructive">−{deletions}</span>
    </span>
  )
}

/** "5 minutes ago", with the exact time on hover. */
export function GitHubTime({ value }: { value: string }) {
  const date = parseFrappeDateTime(value)
  if (!date) return <span>{value}</span>
  return (
    <time dateTime={date.toISOString()} title={format(date, "PPpp")}>
      {differenceInSeconds(new Date(), date) < 60
        ? "just now"
        : formatDistanceToNowStrict(date, { addSuffix: true })}
    </time>
  )
}

/** When a retry is due, in words. One already due waits for the cron's next pass. */
export function NextRetry({ value }: { value: string | null }) {
  const date = value ? parseFrappeDateTime(value) : null
  if (!date || differenceInSeconds(date, new Date()) < 1) {
    return <span>Retrying within 5 minutes</span>
  }
  return (
    <span>
      Next retry{" "}
      <time dateTime={date.toISOString()} title={format(date, "PPpp")}>
        {formatDistanceToNowStrict(date, { addSuffix: true })}
      </time>
    </span>
  )
}

/** Every publication confirm says this (docs/plans/github-issue-sync.md). */
export function MentionsWarning() {
  return (
    <p className="flex gap-2 text-sm leading-5 text-muted-foreground">
      <AtSignIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>
        On GitHub, @mentions notify people and #references link Issues. Private
        images on synced tasks and subtasks will be made public to ensure 2-way
        sync with GitHub.
      </span>
    </p>
  )
}
