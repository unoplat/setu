import * as React from "react"
import { useStore } from "@tanstack/react-form"
import type { FrappeError } from "frappe-react-sdk"
import {
  CheckIcon,
  ChevronRightIcon,
  GitPullRequestIcon,
  MessageSquareIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useIsMobile } from "@/hooks/use-mobile"
import { submitOnce, useAppForm } from "@/lib/form"
import { useGitHubAccount } from "@/lib/github"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"
import type { Draft, Pending, Review, Verdict } from "./pull-review"
import { ReviewDiff, Threads } from "./review-diff"
import { draftFits, ReplyContext } from "./review-lines"

const verdicts = [
  [
    "COMMENT",
    "Comment",
    "Share feedback without approving or requesting changes.",
  ],
  ["APPROVE", "Approve", "Mark these changes as ready to merge."],
  [
    "REQUEST_CHANGES",
    "Request changes",
    "Ask the author to make changes before merging.",
  ],
] as const

interface WorkspaceProps {
  review: Review
  number: number
  pending: Pending
  onDenied: () => void
  onReload: () => void
  onReply: (rootId: number, body: string) => Promise<string | undefined>
  onSubmit: (event: Verdict, body: string, comments: Draft[]) => Promise<void>
}

function Counts({
  additions,
  deletions,
}: {
  additions: number
  deletions: number
}) {
  return (
    <span className="flex shrink-0 gap-2 font-mono text-xs">
      <span className="text-success">+{additions}</span>
      <span className="text-destructive">−{deletions}</span>
    </span>
  )
}

export default function ReviewWorkspace({
  review,
  number,
  pending: draftState,
  onSubmit,
  onDenied,
  onReload,
  onReply,
}: WorkspaceProps) {
  const mobile = useIsMobile()
  const [split, setSplit] = React.useState(true)
  const [index, setIndex] = React.useState(0)
  const [filter, setFilter] = React.useState("")
  const [viewed, setViewed] = React.useState(new Set<number>())
  const { drafts, setDrafts } = draftState
  const { files, comments, state } = review
  // Pending comments kept across a reload whose line left the diff. GitHub
  // refuses the whole review over one, so they must be removed first.
  const stale = drafts.filter(
    (d) =>
      !draftFits(
        files.find((f) => f.filename === d.path),
        d
      )
  )
  const file = files[index]
  const editable = state === "open" && review.can_submit
  const pending = drafts.filter((d) => d.path === file?.filename)
  const total = files.reduce(
    (sum, f) => ({
      additions: sum.additions + f.additions,
      deletions: sum.deletions + f.deletions,
    }),
    { additions: 0, deletions: 0 }
  )
  const finish = editable && (
    <FinishReview
      number={number}
      onSubmit={onSubmit}
      onDenied={onDenied}
      onReload={onReload}
      pending={draftState}
      stale={stale}
      onRemove={(draft) => setDrafts((all) => all.filter((d) => d !== draft))}
      onView={(path) => setIndex(files.findIndex((f) => f.filename === path))}
    />
  )

  return (
    <ReplyContext value={editable ? onReply : null}>
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3 md:px-6 md:pt-5">
        <div className="min-w-0">
          <h2
            className="line-clamp-2 text-lg leading-6 font-semibold wrap-anywhere md:text-2xl"
            title={review.title}
          >
            {review.title}{" "}
            <span className="hidden font-normal text-muted-foreground md:inline">
              #{number}
            </span>
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-compact text-muted-foreground">
            <GitPullRequestIcon className="size-3.5" />{" "}
            <span className="capitalize">{state}</span>
            <code>{review.head.slice(0, 8)}</code>
            {comments.length > 0 && (
              <Dialog>
                <DialogTrigger render={<Button size="xs" variant="ghost" />}>
                  <MessageSquareIcon /> {comments.length}{" "}
                  {comments.length === 1 ? "comment" : "comments"}
                </DialogTrigger>
                <DialogContent className="max-h-5/6 overflow-y-auto sm:max-w-xl">
                  <DialogTitle>Review threads</DialogTitle>
                  <Threads comments={comments} showLocation />
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>
        {finish && (
          <div className="absolute end-4 bottom-2 pb-safe-bottom md:static md:pb-0">
            {finish}
          </div>
        )}
      </div>
      {review.truncated && (
        <p
          role="status"
          className="border-y bg-muted px-4 py-2 text-compact md:px-6"
        >
          This review is incomplete. Open GitHub to see all files and comments.
        </p>
      )}
      {!file ? (
        <p className="m-auto p-4 text-muted-foreground">
          No changed files to show.
        </p>
      ) : (
        <>
          <div className="hidden shrink-0 items-center gap-5 border-b px-6 py-2 md:flex">
            <h3 className="me-auto font-semibold">
              Files changed{" "}
              <span className="ms-1 text-muted-foreground">{files.length}</span>
            </h3>
            <Counts {...total} />
            <div
              role="group"
              aria-label="Diff layout"
              className="flex rounded-lg border p-0.5"
            >
              {[false, true].map((value) => (
                <Button
                  key={String(value)}
                  variant={value === split ? "secondary" : "ghost"}
                  size="xs"
                  aria-pressed={value === split}
                  onClick={() => setSplit(value)}
                >
                  {value ? "Split" : "Unified"}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex min-h-0 flex-1">
            <aside className="hidden w-60 shrink-0 flex-col gap-3 border-e bg-muted/20 p-4 md:flex lg:w-72">
              <p className="text-compact font-medium">
                Changed files{" "}
                <span className="float-end text-xs font-normal text-muted-foreground">
                  {viewed.size} of {files.length} viewed
                </span>
              </p>
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter files"
                aria-label="Filter files"
                type="search"
              />
              <nav aria-label="Changed files" className="overflow-y-auto">
                {files.map(
                  (f, i) =>
                    f.filename.toLowerCase().includes(filter.toLowerCase()) && (
                      <button
                        type="button"
                        key={f.filename}
                        title={f.filename}
                        aria-current={i === index ? "true" : undefined}
                        onClick={() => setIndex(i)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-start text-compact hover:bg-muted focus-visible:outline-ring aria-current:bg-primary/15 aria-current:font-medium"
                      >
                        <span className="me-auto min-w-0 wrap-anywhere">
                          {f.filename.split("/").map((part, i) => (
                            <React.Fragment key={i}>
                              {i > 0 && (
                                <>
                                  /<wbr />
                                </>
                              )}
                              {part}
                            </React.Fragment>
                          ))}
                        </span>
                        {viewed.has(i) && (
                          <CheckIcon
                            aria-label="Viewed"
                            className="size-3.5 shrink-0"
                          />
                        )}
                        <Counts {...f} />
                      </button>
                    )
                )}
              </nav>
            </aside>
            <div
              key={file.filename}
              className="min-w-0 flex-1 overflow-auto overscroll-contain md:p-5"
            >
              <section className="md:overflow-hidden md:rounded-lg md:border">
                <div className="flex min-h-11 items-center gap-3 border-y bg-muted/60 px-4 py-2 text-xs md:border-t-0">
                  <select
                    aria-label="Changed file"
                    className="h-8 min-w-0 flex-1 truncate bg-transparent font-mono md:hidden"
                    value={index}
                    onChange={(e) => setIndex(Number(e.target.value))}
                  >
                    {files.map((f, i) => (
                      <option key={f.filename} value={i}>
                        {f.filename}
                      </option>
                    ))}
                  </select>
                  <span className="text-muted-foreground md:hidden">
                    {index + 1} of {files.length}
                  </span>
                  <span className="me-auto hidden min-w-0 font-mono font-medium wrap-anywhere md:block">
                    {file.filename}
                  </span>
                  {pending.length > 0 && (
                    <span className="hidden shrink-0 text-sidebar-primary md:inline">
                      {pending.length} pending
                    </span>
                  )}
                  <Counts {...file} />
                  <label className="hidden items-center gap-2 md:flex">
                    <input
                      type="checkbox"
                      className="accent-primary dark:scheme-dark"
                      checked={viewed.has(index)}
                      onChange={(e) => {
                        const next = new Set(viewed)
                        if (e.target.checked) next.add(index)
                        else next.delete(index)
                        setViewed(next)
                      }}
                    />
                    Viewed
                  </label>
                </div>
                {file.previous_filename && (
                  <p className="px-4 py-2 text-compact wrap-anywhere">
                    Renamed from <code>{file.previous_filename}</code>
                  </p>
                )}
                <ReviewDiff
                  file={file}
                  split={!mobile && split}
                  editable={editable}
                  atLimit={drafts.length >= 100}
                  comments={comments.filter((c) => c.path === file.filename)}
                  drafts={pending}
                  onChange={(draft, body) => {
                    const others = drafts.filter(
                      (d) =>
                        d.path !== draft.path ||
                        d.side !== draft.side ||
                        d.line !== draft.line
                    )
                    setDrafts(body ? [...others, { ...draft, body }] : others)
                  }}
                />
              </section>
            </div>
          </div>
        </>
      )}
      <footer className="shrink-0 border-t bg-card pb-safe-bottom md:hidden">
        <div className="flex min-h-15 items-center gap-2 px-4 py-2">
          {files.length > 1 && (
            <Button
              size="touch"
              variant="outline"
              onClick={() => setIndex((index + 1) % files.length)}
            >
              {index === files.length - 1 ? "First file" : "Next file"}
              <ChevronRightIcon />
            </Button>
          )}
        </div>
      </footer>
    </ReplyContext>
  )
}

function FinishReview({
  number,
  pending: { drafts, summary, setSummary },
  stale,
  onSubmit,
  onDenied,
  onReload,
  onRemove,
  onView,
}: Omit<WorkspaceProps, "review" | "onReply"> & {
  stale: Draft[]
  onRemove: (draft: Draft) => void
  onView: (path: string) => void
}) {
  const [open, setOpen] = React.useState(false)
  const login = useGitHubAccount().data?.message.login
  const [error, setError] = React.useState("")
  const form = useAppForm({
    defaultValues: summary,
    onSubmit: async ({ value }) => {
      setError("")
      try {
        await onSubmit(value.event, value.body.trim(), drafts)
      } catch (failure) {
        if (frappeExceptionType(failure) === "PermissionError")
          return onDenied()
        setError(
          failure &&
            typeof failure === "object" &&
            "message" in failure &&
            typeof failure.message === "string"
            ? frappeErrorMessage(failure as FrappeError)
            : "Couldn’t confirm submission. Check GitHub before trying again."
        )
      }
    },
  })
  const { isSubmitting, values } = useStore(form.store)
  const needsBody =
    values.event === "REQUEST_CHANGES" ||
    (values.event === "COMMENT" && !drafts.length)
  // Keep the summary above this session, so a reload doesn't lose it.
  React.useEffect(() => {
    setSummary({ body: values.body, event: values.event })
  }, [setSummary, values.body, values.event])
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (isSubmitting) details.cancel()
        else setOpen(next)
      }}
    >
      <DialogTrigger render={<Button className="ms-auto h-11 md:h-9" />}>
        Finish review{" "}
        {drafts.length > 0 && (
          <span className="rounded-full bg-primary-foreground/15 px-1.5 text-xs">
            {drafts.length}
          </span>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-9/10 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Finish review</DialogTitle>
          <DialogDescription>
            PR #{number} ·{" "}
            {login ? `Reviewing as @${login}` : "Using your GitHub account"}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (!error && !stale.length && (!needsBody || values.body.trim()))
              void submitOnce(form)
          }}
        >
          <fieldset
            disabled={isSubmitting || !!error}
            className="grid min-w-0 gap-4"
          >
            <form.Field name="body">
              {(field) => (
                <label className="grid gap-2 font-medium">
                  Summary{!needsBody && " (optional)"}
                  <Textarea
                    maxLength={65536}
                    required={needsBody}
                    className="min-h-24"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
                        e.currentTarget.form?.requestSubmit()
                    }}
                  />
                </label>
              )}
            </form.Field>
            <form.Field name="event">
              {(field) => (
                <div className="grid gap-3">
                  {verdicts.map(([value, label, help]) => (
                    <label key={value} className="flex gap-3">
                      <input
                        type="radio"
                        className="mt-0.5 size-4 shrink-0 accent-primary dark:scheme-dark"
                        name="verdict"
                        checked={field.state.value === value}
                        onChange={() => field.handleChange(value)}
                      />
                      <span className="font-medium">
                        {label}
                        <span className="mt-1 block text-compact font-normal text-muted-foreground">
                          {help}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </form.Field>
            {!!drafts.length && (
              <details className="border-t pt-3 text-compact">
                <summary className="cursor-pointer">
                  {drafts.length} pending{" "}
                  {drafts.length === 1 ? "comment" : "comments"}
                </summary>
                {drafts.map((d) => (
                  <div className="mt-2" key={`${d.path}:${d.side}:${d.line}`}>
                    <button
                      type="button"
                      className="text-start wrap-anywhere text-sidebar-primary hover:underline"
                      onClick={() => {
                        setOpen(false)
                        onView(d.path)
                      }}
                    >
                      {d.path}:{d.line} ({d.side === "LEFT" ? "old" : "new"})
                    </button>
                    <p className="wrap-anywhere whitespace-pre-wrap">
                      {d.body}
                    </p>
                  </div>
                ))}
              </details>
            )}
          </fieldset>
          {stale.length > 0 && (
            <div className="grid gap-2 border-t pt-3 text-compact">
              <p role="alert" className="text-destructive">
                {stale.length === 1
                  ? "This pending comment is on a line that's no longer in the diff."
                  : `These ${stale.length} pending comments are on lines that are no longer in the diff.`}{" "}
                Copy what you want to keep, then remove{" "}
                {stale.length === 1 ? "it" : "them"} to submit.
              </p>
              {stale.map((d) => (
                <div
                  key={`${d.path}:${d.side}:${d.line}`}
                  className="flex items-start gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs wrap-anywhere text-muted-foreground">
                      {d.path}:{d.line} ({d.side === "LEFT" ? "old" : "new"})
                    </p>
                    <p className="wrap-anywhere whitespace-pre-wrap">
                      {d.body}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="destructive"
                    onClick={() => onRemove(d)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
          {error && (
            <div className="grid gap-2 text-compact">
              <p role="alert" className="wrap-anywhere text-destructive">
                {error}
              </p>
              <p>
                Reload to review the latest commit. Your summary and pending
                comments stay.
              </p>
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                disabled={isSubmitting}
                onClick={onReload}
              >
                Reload
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                isSubmitting ||
                !!error ||
                stale.length > 0 ||
                (needsBody && !values.body.trim())
              }
            >
              {isSubmitting ? "Submitting…" : "Submit review to GitHub"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
