import {
  GitMergeIcon,
  GitPullRequestClosedIcon,
  GitPullRequestDraftIcon,
  GitPullRequestIcon,
} from "lucide-react"

/** How a pull request's state is named and drawn. */
export const PULL_STATES = {
  open: { label: "Open", icon: GitPullRequestIcon, tone: "text-success" },
  draft: {
    label: "Draft",
    icon: GitPullRequestDraftIcon,
    tone: "text-muted-foreground",
  },
  closed: {
    label: "Closed",
    icon: GitPullRequestClosedIcon,
    tone: "text-destructive",
  },
  merged: { label: "Merged", icon: GitMergeIcon, tone: "text-info" },
}
