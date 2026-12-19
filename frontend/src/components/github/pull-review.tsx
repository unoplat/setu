import * as React from "react"
import { useFrappe } from "@/lib/frappe-query"
import { ArrowLeftIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogFullscreenContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { useVisualViewport } from "@/hooks/use-visual-viewport"
import { useScope } from "@/lib/commands"
import type { FrappeError } from "frappe-react-sdk"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"
import { useGitHubAccount } from "@/lib/github"

const ReviewWorkspace = React.lazy(() => import("./review-workspace"))

interface PullReviewProps {
  task: string
  number: number
  url: string
}

export interface Review {
  title: string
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

/** What the reviewer has written. It lives in the dialog, so a reload keeps it. */
export interface Pending {
  drafts: Draft[]
  setDrafts: React.Dispatch<React.SetStateAction<Draft[]>>
  summary: { body: string; event: Verdict }
  setSummary: (summary: { body: string; event: Verdict }) => void
}

const EMPTY_SUMMARY = { body: "", event: "COMMENT" as Verdict }

export function PullReview(props: PullReviewProps) {
  const login = useGitHubAccount().data?.message.login
  return (
    <ReviewDialog
      key={`${props.task}:${props.number}:${props.url}:${login}`}
      {...props}
    />
  )
}

function ReviewDialog({ task, number, url }: PullReviewProps) {
  const [open, setOpen] = React.useState(false)
  const [drafts, setDrafts] = React.useState<Draft[]>([])
  const [summary, setSummary] = React.useState(EMPTY_SUMMARY)
  const [discard, setDiscard] = React.useState(false)
  const dirty = drafts.length > 0 || !!summary.body.trim()
  const pending: Pending = { drafts, setDrafts, summary, setSummary }
  const [version, setVersion] = React.useState(0)
  const viewport = useVisualViewport(open)
  useScope("confirm", open)

  function close() {
    setDrafts([])
    setSummary(EMPTY_SUMMARY)
    setDiscard(false)
    setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (!next && dirty) {
          details.cancel()
          setDiscard(true)
        } else setOpen(next)
      }}
    >
      <DialogTrigger
        render={<Button size="sm" variant="outline" className="ms-auto" />}
        aria-label={`Review pull request #${number}`}
      >
        Review
      </DialogTrigger>
      <DialogFullscreenContent
        className="overflow-hidden"
        style={
          {
            "--dialog-h":
              viewport.height === undefined
                ? undefined
                : `${viewport.height}px`,
            "--dialog-top":
              viewport.top === undefined ? undefined : `${viewport.top}px`,
          } as React.CSSProperties
        }
      >
        <header className="flex shrink-0 items-center justify-between gap-3 px-4 py-1 md:justify-start md:border-b md:px-6 md:py-2">
          <DialogClose
            render={<Button variant="ghost" size="touch" className="-ms-4" />}
          >
            <ArrowLeftIcon /> Task{" "}
            <span className="hidden md:inline">{task}</span>
          </DialogClose>
          <DialogTitle>PR #{number}</DialogTitle>
          {/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(url) && (
            <a
              href={url}
              rel="noopener noreferrer"
              target="_blank"
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "-me-3 text-muted-foreground md:ms-auto",
              })}
            >
              <span className="hidden md:inline">Open on</span> GitHub{" "}
              <ExternalLinkIcon className="size-3.5" />
            </a>
          )}
        </header>
        {open && (
          <React.Suspense fallback={<Loading />}>
            <ReviewSession
              key={version}
              task={task}
              number={number}
              pending={pending}
              onReload={() => setVersion((v) => v + 1)}
              onSubmitted={() => {
                close()
                toast.success("Review submitted to GitHub.")
              }}
            />
          </React.Suspense>
        )}
        <ConfirmDialog
          open={discard}
          onOpenChange={setDiscard}
          onConfirm={async () => close()}
        >
          <ConfirmHeader
            tone="destructive"
            icon={<Trash2Icon />}
            title="Discard this review?"
            description="Your summary and pending comments haven’t been sent to GitHub. Leaving will delete them."
          />
          <ConfirmFooter
            tone="destructive"
            label="Discard review"
            pendingLabel="Discarding…"
            ready
          />
        </ConfirmDialog>
      </DialogFullscreenContent>
    </Dialog>
  )
}

function Loading() {
  return (
    <p role="status" className="m-auto flex items-center gap-2">
      <Spinner /> Loading review…
    </p>
  )
}

// Private data lives only inside this opening of the dialog, never in SWR or task state.
function ReviewSession({
  task,
  number,
  pending,
  onReload,
  onSubmitted,
}: {
  task: string
  number: number
  pending: Pending
  onReload: () => void
  onSubmitted: () => void
}) {
  const { call } = useFrappe()
  const [review, setReview] = React.useState<Review | null>()
  const [denied, setDenied] = React.useState(false)
  const [loadError, setLoadError] = React.useState("")
  React.useEffect(() => {
    let active = true
    void call
      .post<{ message: Review }>("setu.api.github_review.get_review", {
        task,
        number,
      })
      .then(({ message }) => {
        if (active) setReview(message ?? null)
      })
      .catch((failure: unknown) => {
        if (!active) return
        // The server's reason when it gave one; a refusal without one still
        // says it is about access, not a broken connection.
        const error = failure as FrappeError & { _server_messages?: string }
        setLoadError(
          error?._server_messages
            ? frappeErrorMessage(error)
            : frappeExceptionType(failure) === "PermissionError"
              ? "You need access to this task and its pull request on GitHub to review it."
              : ""
        )
        setReview(null)
      })
    return () => {
      active = false
    }
  }, [call, task, number])

  if (review === undefined) return <Loading />
  if (!review)
    return (
      <div className="m-auto max-w-md space-y-4 p-6 text-center">
        <p role="alert">
          {denied
            ? "Review not submitted. You need permission to edit this task and review the pull request on GitHub."
            : loadError ||
              "Couldn’t open this review. Check that you can still access the task and repository with your connected GitHub account."}
        </p>
        <Button variant="outline" onClick={onReload}>
          Try again
        </Button>
      </div>
    )
  return (
    <ReviewWorkspace
      key={review.head}
      review={review}
      number={number}
      pending={pending}
      onReload={onReload}
      onDenied={() => {
        setDenied(true)
        setReview(null)
      }}
      onReply={async (rootId, body) => {
        try {
          const { message } = await call.post<{
            message: Review["comments"][number]
          }>("setu.api.github_review.reply_to_thread", {
            task,
            number,
            reviewer_id: review.reviewer_id,
            comment_id: rootId,
            body,
          })
          // Show it in its thread now; the next reload reads it from GitHub.
          if (message?.id)
            setReview((current) =>
              current
                ? { ...current, comments: [...current.comments, message] }
                : current
            )
        } catch (failure) {
          const error = failure as FrappeError & { _server_messages?: string }
          return error?._server_messages
            ? frappeErrorMessage(error)
            : "Couldn’t confirm your reply. Check GitHub before replying again."
        }
      }}
      onSubmit={async (event, body, comments) => {
        const result = await call.post<{ message: { url: string } }>(
          "setu.api.github_review.submit_review",
          {
            task,
            number,
            head: review.head,
            reviewer_id: review.reviewer_id,
            event,
            body,
            comments: JSON.stringify(comments),
          }
        )
        if (!result.message?.url)
          throw new Error(
            "Check GitHub before submitting again. The review wasn’t confirmed."
          )
        onSubmitted()
      }}
    />
  )
}
