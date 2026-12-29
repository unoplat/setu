import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"
import { toast } from "sonner"

import type { ReviewDraft } from "@/components/github/review-draft"
import { Button } from "@/components/ui/button"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { usePullReview, type PullDetail } from "@/lib/pulls"
import { PullsLoading, PullsMessage } from "./pulls-gate"

const ReviewWorkspace = React.lazy(
  () => import("@/components/github/review-workspace")
)

/** The Files changed tab: the diff, its threads and the review being written. */
export function PullFiles({
  project,
  pull,
  pullReadAt,
  draft,
  onSubmitted,
}: {
  project: string
  pull: PullDetail
  /** When `pull` was read, to tell which of it and the diff is newer. */
  pullReadAt: number
  draft: ReviewDraft
  onSubmitted: () => void
}) {
  const { number } = pull
  const { review, error, readAt, reload, reply, submit } = usePullReview(
    project,
    number
  )
  const [denied, setDenied] = React.useState(false)

  if (denied || error)
    return (
      <PullsMessage
        title={denied ? "Review not submitted" : "Couldn’t open the changes"}
        description={
          error
            ? frappeErrorMessage(error)
            : "You need permission to edit this project and to review the pull request on GitHub."
        }
      >
        <Button
          variant="outline"
          onClick={() => {
            setDenied(false)
            reload()
          }}
        >
          Try again
        </Button>
      </PullsMessage>
    )
  if (!review) return <PullsLoading label="Loading changes…" />

  const moved = pull.head_sha !== review.head && pullReadAt > readAt
  const open = pull.state === "open" || pull.state === "draft"
  return (
    <React.Suspense fallback={<PullsLoading label="Loading changes…" />}>
      {moved ? (
        <div
          role="status"
          className="flex shrink-0 items-center gap-3 border-b bg-muted px-4 py-2 text-compact md:px-6"
        >
          New commits were pushed. Reload to review the latest changes; your
          pending comments stay.
          <Button size="sm" variant="outline" onClick={reload}>
            Reload
          </Button>
        </div>
      ) : null}
      <ReviewWorkspace
        key={review.head}
        review={review}
        editable={open && review.state === "open" && review.can_submit}
        number={number}
        draft={draft}
        onReload={reload}
        onDenied={() => setDenied(true)}
        onReply={async (rootId, body) => {
          try {
            await reply(rootId, body)
          } catch (failure) {
            const refusal = failure as FrappeError
            return "_server_messages" in refusal
              ? frappeErrorMessage(refusal)
              : "Couldn’t confirm your reply. Check GitHub before replying again."
          }
        }}
        onSubmit={async (event, body, comments) => {
          await submit(event, body, comments)
          toast.success("Review submitted to GitHub.")
          onSubmitted()
        }}
      />
    </React.Suspense>
  )
}
