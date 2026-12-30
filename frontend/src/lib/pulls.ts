import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { z } from "zod"

import { useFrappe } from "@/lib/frappe-query"
import { useGitHubAccount, useProjectGitHub, type TaskPull } from "@/lib/github"
import { queryKeys } from "@/lib/query-keys"

/*
 * A project's pull requests (setu.api.github_pulls, setu.api.github_review),
 * read from GitHub with the viewer's own token. They may be private to the
 * viewer: every key holds their GitHub login, and disconnecting it drops them.
 */

export type PullState = TaskPull["state"]
export type ChecksVerdict = TaskPull["checks"]

/** What a row and the page's header both show. */
export interface PullSummary {
  number: number
  title: string
  draft: boolean
  author: string
  created_at: string
  updated_at: string
  additions: number
  deletions: number
  base: string
  head: string
  labels: string[]
  conflicts: boolean
  review_decision: "approved" | "changes_requested" | "review_required" | null
  /** Logins of the people asked to review; teams are left out. */
  requested_reviewers: string[]
  checks: ChecksVerdict
}

interface PullPage {
  viewer: string
  repository: string
  total: number
  next_cursor: string | null
  checks_available: boolean
  pulls: PullSummary[]
}

export interface PullReviewer {
  name: string
  state:
    | "requested"
    | "approved"
    | "changes_requested"
    | "commented"
    | "dismissed"
}

export interface CheckRun {
  name: string
  url: string | null
  state: "success" | "failure" | "pending" | "skipped"
}

export interface PullEvent {
  id: string
  kind:
    | "commit"
    | "comment"
    | "review"
    | "review_requested"
    | "ready"
    | "draft"
    | "force_pushed"
    | "merged"
    | "closed"
    | "reopened"
  actor: string
  at: string
  /** Sanitized HTML; empty when there is nothing to read. */
  body: string
  commit?: { sha: string; title: string }
  review?: "approved" | "changes_requested" | "commented" | "dismissed"
  /** Inline comments sent with the review. */
  comment_count?: number
  reviewer?: string
}

export interface PullDetail extends PullSummary {
  viewer: string
  repository: string
  url: string
  state: PullState
  head_sha: string
  body: string
  changed_files: number
  commit_count: number
  reviewers: PullReviewer[]
  check_runs: CheckRun[]
  checks_available: boolean
  timeline: PullEvent[]
  timeline_truncated: boolean
  linked_tasks: { name: string; subject: string; status: string }[]
}

/** The diff and its threads (setu.api.github_review.get_review). */
export interface Review {
  reviewer_id: string
  can_submit: boolean
  head: string
  state: "open" | "closed" | "merged"
  files: {
    filename: string
    previous_filename?: string
    status: string
    additions: number
    deletions: number
    patch?: string
  }[]
  comments: {
    id: number
    path: string
    line: number | null
    side: "LEFT" | "RIGHT" | null
    body: string
    author: string
    in_reply_to_id: number | null
  }[]
  truncated: boolean
}

export interface Draft {
  path: string
  line: number
  side: "LEFT" | "RIGHT"
  body: string
}

export type Verdict = "COMMENT" | "APPROVE" | "REQUEST_CHANGES"

const LIST_POLL_MS = 60_000
const DETAIL_POLL_MS = 60_000
const CHECKS_POLL_MS = 45_000

/** Whether the project has a repository, so its Pull requests section shows.
 *  `project` null skips the call. */
export function useHasPullRequests(project: string | null) {
  return useProjectGitHub(project).data?.message.connected ?? false
}

/** The login the viewer connected, or null: nothing is read without one. */
function useViewerLogin() {
  const account = useGitHubAccount().data?.message
  return account?.connected ? account.login : null
}

/** The open pull requests, a page at a time, the latest updated first. */
export function usePulls(project: string) {
  const { call } = useFrappe()
  const login = useViewerLogin()
  return useInfiniteQuery({
    queryKey: queryKeys.github.pulls.list(login ?? "", project),
    queryFn: ({ pageParam }) =>
      call
        .post<{ message: PullPage }>("setu.api.github_pulls.list_pulls", {
          project,
          cursor: pageParam,
        })
        .then((response) => response.message),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    enabled: login !== null,
    // A failure (GitHub's rate limit above all) stops the polling until the
    // reader tries again.
    refetchInterval: (query) => (query.state.error ? false : LIST_POLL_MS),
  })
}

export function usePull(project: string, number: number) {
  const { call } = useFrappe()
  const login = useViewerLogin()
  return useQuery({
    queryKey: queryKeys.github.pulls.detail(login ?? "", project, number),
    queryFn: () =>
      call
        .post<{ message: PullDetail }>("setu.api.github_pulls.get_pull", {
          project,
          number,
        })
        .then((response) => response.message),
    enabled: login !== null,
    refetchInterval: (query) => {
      if (query.state.error) return false
      return query.state.data?.checks === "pending"
        ? CHECKS_POLL_MS
        : DETAIL_POLL_MS
    },
  })
}

/**
 * The Files changed tab's data: the diff, read once and then only on `reload`
 * (it must not move under a reviewer) and dropped with the page; and the two
 * writes of a review, neither ever retried.
 */
export function usePullReview(project: string, number: number) {
  const { call } = useFrappe()
  const queryClient = useQueryClient()
  const login = useViewerLogin()
  const queryKey = queryKeys.github.pulls.diff(login ?? "", project, number)
  const { data, error, dataUpdatedAt } = useQuery({
    queryKey,
    queryFn: () =>
      call
        .post<{ message: Review }>("setu.api.github_review.get_review", {
          project,
          number,
        })
        .then((response) => response.message),
    enabled: login !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })

  return {
    review: data,
    error,
    readAt: dataUpdatedAt,
    reload: () => void queryClient.resetQueries({ queryKey }),

    reply: async (commentId: number, body: string) => {
      const { message } = await call.post<{
        message: Review["comments"][number]
      }>("setu.api.github_review.reply_to_thread", {
        project,
        number,
        reviewer_id: data?.reviewer_id,
        comment_id: commentId,
        body,
      })
      // Shown in its thread now; the next reload reads it from GitHub.
      if (message?.id)
        queryClient.setQueryData<Review>(queryKey, (current) =>
          current
            ? { ...current, comments: [...current.comments, message] }
            : current
        )
    },

    submit: async (event: Verdict, body: string, comments: Draft[]) => {
      const { message } = await call.post<{ message?: { url: string } }>(
        "setu.api.github_review.submit_review",
        {
          project,
          number,
          head: data?.head,
          reviewer_id: data?.reviewer_id,
          event,
          body,
          comments: JSON.stringify(comments),
        }
      )
      if (!message?.url)
        throw new Error(
          "Check GitHub before submitting again. The review wasn’t confirmed."
        )
      void queryClient.invalidateQueries({
        queryKey: queryKeys.github.pulls.all,
      })
    },
  }
}

/** The one status a row shows: the first that applies, the most urgent first. */
export const PULL_STATUSES = {
  checks_failing: { label: "Checks failing", tone: "text-destructive" },
  conflicts: { label: "Conflicts", tone: "text-warning" },
  changes_requested: { label: "Changes requested", tone: "text-destructive" },
  draft: { label: "Draft", tone: "text-muted-foreground" },
  your_review: { label: "Your review", tone: "text-foreground" },
  checks_running: { label: "Checks running", tone: "text-muted-foreground" },
  review_required: { label: "Review required", tone: "text-muted-foreground" },
  approved: { label: "Approved", tone: "text-success" },
  checks_passed: { label: "Checks passed", tone: "text-success" },
} as const

export type PullStatus = keyof typeof PULL_STATUSES

/** What the row says: a conflict names the branch it is with. */
export function pullStatusLabel(status: PullStatus, pull: PullSummary) {
  const { label } = PULL_STATUSES[status]
  return status === "conflicts" ? `${label} with ${pull.base}` : label
}

export function pullStatus(
  pull: PullSummary,
  viewer: string
): PullStatus | null {
  if (pull.checks === "failure") return "checks_failing"
  if (pull.conflicts) return "conflicts"
  if (pull.review_decision === "changes_requested") return "changes_requested"
  if (pull.draft) return "draft"
  if (pull.requested_reviewers.includes(viewer)) return "your_review"
  if (pull.checks === "pending") return "checks_running"
  if (pull.review_decision === "review_required") return "review_required"
  if (pull.review_decision === "approved") return "approved"
  if (pull.checks === "success") return "checks_passed"
  return null
}

const text = z
  .union([z.string(), z.number(), z.boolean()])
  .transform(String)
  .optional()
  .catch(undefined)

/** The list's filters, kept in the URL. */
export const pullListSearch = z.object({
  q: text,
  author: text,
  status: z
    .enum(Object.keys(PULL_STATUSES) as [PullStatus, ...PullStatus[]])
    .optional()
    .catch(undefined),
  sort: z.enum(["newest", "oldest"]).optional().catch(undefined),
})
export type PullFilters = z.output<typeof pullListSearch>

export const PULL_TABS = ["summary", "timeline", "files"] as const
export type PullTab = (typeof PULL_TABS)[number]
/**
 * The page's tab, kept in the URL (without one it is the Summary), beside the
 * filters of the list it was opened from, which "Pull requests" leads back to.
 */
export const pullSearch = pullListSearch.extend({
  tab: z.enum(PULL_TABS).optional().catch(undefined),
})

/** Every loaded pull request once: one updated between two reads moves pages. */
export function loadedPulls(pages: readonly PullPage[]): PullSummary[] {
  const pulls = new Map<number, PullSummary>()
  for (const page of pages)
    for (const pull of page.pulls)
      if (!pulls.has(pull.number)) pulls.set(pull.number, pull)
  return [...pulls.values()]
}

export function filterPulls(
  pulls: readonly PullSummary[],
  { q, author, status, sort }: PullFilters,
  viewer: string
): PullSummary[] {
  const words = q?.trim().toLowerCase()
  const shown = pulls.filter(
    (pull) =>
      (!author || pull.author === author) &&
      (!status || pullStatus(pull, viewer) === status) &&
      (!words ||
        [pull.title, `#${pull.number}`, pull.author, pull.head].some((value) =>
          value.toLowerCase().includes(words)
        ))
  )
  // Unsorted, they keep GitHub's order: the latest updated first.
  if (!sort) return shown
  const direction = sort === "newest" ? -1 : 1
  return shown.sort(
    (a, b) => direction * (Date.parse(a.created_at) - Date.parse(b.created_at))
  )
}

export interface PullGroup {
  label: string
  pulls: PullSummary[]
}

/** What waits on the viewer first, then their own, then everyone else's. */
export function groupPulls(
  pulls: readonly PullSummary[],
  viewer: string
): PullGroup[] {
  const requested: PullSummary[] = []
  const own: PullSummary[] = []
  const others: PullSummary[] = []
  for (const pull of pulls) {
    if (pull.requested_reviewers.includes(viewer)) requested.push(pull)
    else if (pull.author === viewer) own.push(pull)
    else others.push(pull)
  }
  return [
    { label: "Review requested", pulls: requested },
    { label: "Yours", pulls: own },
    { label: "Others", pulls: others },
  ].filter((group) => group.pulls.length > 0)
}
