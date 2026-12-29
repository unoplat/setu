import {
  CheckIcon,
  EyeIcon,
  FileDiffIcon,
  GitCommitHorizontalIcon,
  GitMergeIcon,
  GitPullRequestClosedIcon,
  GitPullRequestDraftIcon,
  GitPullRequestIcon,
  MessageSquareIcon,
  UploadIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react"

import { CommentBody } from "@/components/comment-body"
import { RelativeTime } from "@/components/relative-time"
import {
  Timeline,
  TimelineContent,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
} from "@/components/reui/timeline"
import type { PullDetail, PullEvent } from "@/lib/pulls"
import { cn } from "@/lib/utils"
import { CountedHeading } from "./pull-parts"

/** An event as the timeline tells it: "<actor> <says>". */
interface Told {
  icon: LucideIcon
  tone?: string
  says: string
}

const REVIEWS: Record<NonNullable<PullEvent["review"]>, Told> = {
  approved: {
    icon: CheckIcon,
    tone: "text-success",
    says: "approved these changes",
  },
  changes_requested: {
    icon: FileDiffIcon,
    tone: "text-destructive",
    says: "requested changes",
  },
  commented: { icon: EyeIcon, says: "reviewed" },
  dismissed: { icon: EyeIcon, says: "left a review, since dismissed" },
}

function tell(event: PullEvent): Told {
  switch (event.kind) {
    case "commit":
      return {
        icon: GitCommitHorizontalIcon,
        says: `pushed ${event.commit?.title ?? "a commit"}`,
      }
    case "comment":
      return { icon: MessageSquareIcon, says: "commented" }
    case "review":
      return REVIEWS[event.review ?? "commented"]
    case "review_requested":
      return {
        icon: UserRoundIcon,
        says: `asked ${event.reviewer ?? "someone"} to review`,
      }
    case "ready":
      return { icon: GitPullRequestIcon, says: "marked this ready for review" }
    case "draft":
      return {
        icon: GitPullRequestDraftIcon,
        says: "turned this into a draft",
      }
    case "force_pushed":
      return { icon: UploadIcon, says: "force-pushed the branch" }
    case "merged":
      return {
        icon: GitMergeIcon,
        tone: "text-info",
        says: "merged this pull request",
      }
    case "closed":
      return {
        icon: GitPullRequestClosedIcon,
        tone: "text-destructive",
        says: "closed this pull request",
      }
    case "reopened":
      return {
        icon: GitPullRequestIcon,
        tone: "text-success",
        says: "reopened this pull request",
      }
  }
}

/** The Timeline tab (Paper: PR · 11), the newest event first. */
export function PullTimeline({ pull }: { pull: PullDetail }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-10 md:py-8">
      <div className="mx-auto flex max-w-190 flex-col gap-5">
        <CountedHeading count="Newest first" className="justify-between">
          Timeline
        </CountedHeading>
        {/* A history, not progress: no step is marked as reached. */}
        <Timeline value={0}>
          {pull.timeline.toReversed().map((event, index) => (
            <Event key={event.id} step={index + 1} event={event} />
          ))}
          {pull.timeline_truncated ? null : (
            <Entry
              step={pull.timeline.length + 1}
              actor={pull.author}
              at={pull.created_at}
              icon={GitPullRequestIcon}
              tone="text-success"
              says="opened this pull request"
            />
          )}
        </Timeline>
        {pull.timeline_truncated ? (
          <p className="text-compact text-muted-foreground">
            Only the latest activity is shown.{" "}
            <a
              href={pull.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              See all of it on GitHub
            </a>
          </p>
        ) : null}
      </div>
    </div>
  )
}

function Event({ step, event }: { step: number; event: PullEvent }) {
  const comments = event.comment_count ?? 0
  return (
    <Entry
      step={step}
      actor={event.actor}
      at={event.at}
      sha={event.commit?.sha}
      {...tell(event)}
    >
      {event.body || comments ? (
        <div className="mt-2 flex flex-col gap-1.5 rounded-lg border bg-card px-3.5 py-3 text-card-foreground">
          {event.body ? (
            <CommentBody content={event.body} flavour="github" />
          ) : null}
          {comments ? (
            <p className="text-xs text-muted-foreground">
              {comments} {comments === 1 ? "comment" : "comments"} on the code
            </p>
          ) : null}
        </div>
      ) : null}
    </Entry>
  )
}

function Entry({
  step,
  actor,
  at,
  icon: Icon,
  tone = "text-muted-foreground",
  says,
  sha,
  children,
}: Told & {
  step: number
  actor: string
  at: string
  sha?: string
  children?: React.ReactNode
}) {
  return (
    <TimelineItem
      step={step}
      className="group-data-[orientation=vertical]/timeline:ms-10.5 group-data-[orientation=vertical]/timeline:not-last:pb-5"
    >
      <TimelineSeparator className="bg-border group-data-[orientation=vertical]/timeline:-left-7 group-data-[orientation=vertical]/timeline:h-[calc(100%-1.75rem)] group-data-[orientation=vertical]/timeline:w-px group-data-[orientation=vertical]/timeline:translate-y-7" />
      <TimelineIndicator className="flex size-7 items-center justify-center border border-border bg-card group-data-[orientation=vertical]/timeline:top-0 group-data-[orientation=vertical]/timeline:-left-7">
        <Icon className={cn("size-3.5", tone)} />
      </TimelineIndicator>
      <div className="flex min-h-7 items-baseline gap-3 pt-1">
        <p className="min-w-0 flex-1 wrap-anywhere text-muted-foreground">
          <span className="font-semibold text-foreground">{actor}</span> {says}{" "}
          {sha ? <code className="text-xs">{sha.slice(0, 7)}</code> : null}
        </p>
        <span className="shrink-0 text-xs text-muted-foreground">
          <RelativeTime value={at} />
        </span>
      </div>
      {children ? (
        <TimelineContent className="text-foreground">
          {children}
        </TimelineContent>
      ) : null}
    </TimelineItem>
  )
}
