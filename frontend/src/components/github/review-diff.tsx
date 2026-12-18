import * as React from "react"
import type { DiffLineAnnotation } from "@pierre/diffs"
import { FileDiff } from "@pierre/diffs/react"
import { MessageSquarePlusIcon, ReplyIcon } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { Draft, Review } from "./pull-review"
import { parseFile, ReplyContext } from "./review-lines"

type FileChange = Review["files"][number]
type Comment = Review["comments"][number]

export function Threads({
  comments,
  showLocation = false,
}: {
  comments: Comment[]
  showLocation?: boolean
}) {
  const threads = new Map<number, Comment[]>()
  for (const c of comments) {
    const id = c.in_reply_to_id ?? c.id
    const thread = threads.get(id) ?? []
    if (c.in_reply_to_id) thread.push(c)
    else thread.unshift(c)
    threads.set(id, thread)
  }
  return (
    <div className="divide-y text-compact">
      {Array.from(threads, ([id, thread]) => (
        <div key={id} className="space-y-3 bg-card p-4 text-card-foreground">
          {showLocation && (
            <p className="font-mono text-xs wrap-anywhere text-muted-foreground">
              {thread[0].path}
              {thread[0].line
                ? `:${thread[0].line} (${thread[0].side === "LEFT" ? "old" : "new"})`
                : " (outdated)"}
            </p>
          )}
          {thread.map((c) => (
            <div key={c.id} className="wrap-anywhere">
              <p className="font-semibold">{c.author}</p>
              <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
            </div>
          ))}
          {/* Only a thread whose first comment is loaded can take a reply. */}
          {!thread[0].in_reply_to_id && <ReplyBox rootId={id} />}
        </div>
      ))}
    </div>
  )
}

function ReplyBox({ rootId }: { rootId: number }) {
  const reply = React.useContext(ReplyContext)
  const [open, setOpen] = React.useState(false)
  const [body, setBody] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const [error, setError] = React.useState("")
  if (!reply) return null
  if (!open)
    return (
      <Button
        size="xs"
        variant="ghost"
        className="-ms-2"
        onClick={() => setOpen(true)}
      >
        <ReplyIcon /> Reply
      </Button>
    )
  async function send() {
    if (sending || !reply) return
    if (!body.trim()) return setError("Enter a reply.")
    setSending(true)
    setError("")
    const failure = await reply(rootId, body.trim())
    setSending(false)
    if (failure) return setError(failure)
    setBody("")
    setOpen(false)
  }
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void send()
      }}
    >
      <Textarea
        autoFocus
        required
        maxLength={65536}
        disabled={sending}
        placeholder="Write a reply…"
        aria-label="Reply"
        className="min-h-16"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
            e.currentTarget.form?.requestSubmit()
          if (e.key === "Escape" && !body.trim()) {
            e.stopPropagation()
            setOpen(false)
          }
        }}
      />
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Replies post to GitHub right away, outside your review.
      </p>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={sending}
          onClick={() => {
            setOpen(false)
            setBody("")
            setError("")
          }}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={sending || !body.trim()}>
          {sending ? "Replying…" : "Reply"}
        </Button>
      </div>
    </form>
  )
}

interface ReviewDiffProps {
  file: FileChange
  split: boolean
  editable: boolean
  atLimit: boolean
  comments: Comment[]
  drafts: Draft[]
  onChange: (draft: Draft, body: string) => void
}

export function ReviewDiff({
  file,
  split,
  editable,
  atLimit,
  comments,
  drafts,
  onChange,
}: ReviewDiffProps) {
  const { resolvedTheme } = useTheme()
  const diff = React.useMemo(() => parseFile(file), [file])
  const [editing, setEditing] = React.useState<Draft | null>(null)
  const [invalid, setInvalid] = React.useState("")
  const input = React.useRef<HTMLTextAreaElement>(null)
  if (!diff)
    return (
      <>
        <p className="p-4 text-compact text-muted-foreground">
          This {file.status} file has no displayable text diff here. Open GitHub
          to inspect it.
        </p>
        <Threads comments={comments} showLocation />
      </>
    )

  // GitHub anchors unchanged context on the new side, even when the user
  // selects its old line number in split mode. Only removed lines use LEFT.
  function target(side: Draft["side"], line: number): Draft | undefined {
    if (side === "LEFT") {
      const hunk = diff?.hunks.find(
        (h) =>
          line >= h.deletionStart && line < h.deletionStart + h.deletionCount
      )
      if (!hunk) return
      const offset = line - hunk.deletionStart + hunk.deletionLineIndex
      for (const block of hunk.hunkContent) {
        if (block.type !== "context") continue
        const i = offset - block.deletionLineIndex
        if (i >= 0 && i < block.lines)
          return target(
            "RIGHT",
            hunk.additionStart +
              block.additionLineIndex -
              hunk.additionLineIndex +
              i
          )
      }
    } else if (
      !diff?.hunks.some(
        (h) =>
          line >= h.additionStart && line < h.additionStart + h.additionCount
      )
    )
      return
    return (
      drafts.find((d) => d.side === side && d.line === line) ?? {
        path: file.filename,
        side,
        line,
        body: "",
      }
    )
  }

  type Annotation = { draft: Draft; comments: Comment[] }
  const annotations = new Map<string, DiffLineAnnotation<Annotation>>()
  function annotate(draft: Draft, comment?: Comment) {
    const { side, line } = draft
    const key = `${side}:${line}`
    const annotation = annotations.get(key) ?? {
      side: side === "LEFT" ? "deletions" : "additions",
      lineNumber: line,
      metadata: { draft, comments: [] as Comment[] },
    }
    if (comment) annotation.metadata.comments.push(comment)
    annotations.set(key, annotation)
  }
  drafts.forEach((d) => annotate(d))
  const detached: Comment[] = []
  for (const c of comments) {
    const parent = comments.find((other) => other.id === c.in_reply_to_id) ?? c
    const anchor =
      parent.line && parent.side && target(parent.side, parent.line)
    if (anchor) annotate(anchor, c)
    else detached.push(c)
  }

  return (
    <>
      {editable && (
        <div className="flex items-center justify-between gap-2 border-b px-4 py-1 text-xs text-muted-foreground">
          Select a line number to comment.
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const h = diff.hunks[0]
              setEditing(
                (h.additionCount
                  ? target("RIGHT", h.additionStart)
                  : target("LEFT", h.deletionStart)) ?? null
              )
            }}
          >
            <MessageSquarePlusIcon /> Add comment
          </Button>
        </div>
      )}
      <FileDiff<Annotation>
        fileDiff={diff}
        options={{
          themeType: resolvedTheme,
          diffStyle: split ? "split" : "unified",
          disableFileHeader: true,
          diffIndicators: "classic",
          hunkSeparators: "metadata",
          overflow: "wrap",
          onLineNumberClick: editable
            ? ({ annotationSide, lineNumber }) => {
                setEditing(
                  target(
                    annotationSide === "deletions" ? "LEFT" : "RIGHT",
                    lineNumber
                  ) ?? null
                )
              }
            : undefined,
        }}
        lineAnnotations={Array.from(annotations.values())}
        renderAnnotation={({ metadata: { draft, comments: thread } }) => (
          <div className="font-sans text-compact text-foreground">
            <Threads comments={thread} />
            {draft.body && (
              <div className="border-y bg-primary/10 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">You · Pending</span>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setEditing(draft)}
                  >
                    Edit
                  </Button>
                </div>
                <p className="my-1 wrap-anywhere whitespace-pre-wrap">
                  {draft.body}
                </p>
                <p className="text-xs text-muted-foreground">
                  Only you can see this until you submit your review.
                </p>
              </div>
            )}
          </div>
        )}
      />
      <Threads comments={detached} showLocation />
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null)
            setInvalid("")
          }
        }}
      >
        {editing && (
          <DialogContent
            initialFocus={input}
            className="max-h-9/10 overflow-y-auto"
          >
            <DialogTitle>
              {editing.body ? "Edit pending comment" : "Add review comment"}
            </DialogTitle>
            <form
              className="grid min-w-0 gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                e.stopPropagation()
                const fields = new FormData(e.currentTarget)
                const body = fields.get("body")
                const side = fields.get("side") === "LEFT" ? "LEFT" : "RIGHT"
                const draft = editing.body
                  ? editing
                  : target(side, Number(fields.get("line")))
                if (!editing.body && atLimit)
                  return setInvalid(
                    "A review can include up to 100 comments. Remove a pending comment first."
                  )
                if (!draft)
                  return setInvalid("Choose a line shown in this diff.")
                if (!editing.body && draft.body)
                  return setInvalid(
                    "You already have a pending comment there. Edit it in the diff."
                  )
                if (typeof body !== "string" || !body.trim())
                  return setInvalid("Enter a comment.")
                onChange(draft, body.trim())
                setInvalid("")
                setEditing(null)
              }}
            >
              <p className="font-mono text-xs wrap-anywhere">{file.filename}</p>
              <fieldset
                className="flex min-w-0 items-center gap-3"
                disabled={!!editing.body}
              >
                <select
                  aria-label="File version"
                  name="side"
                  className="rounded-md border bg-background p-2"
                  defaultValue={editing.side}
                >
                  <option value="LEFT">Old file</option>
                  <option value="RIGHT">New file</option>
                </select>
                <label className="flex items-center gap-3">
                  Line
                  <Input
                    required
                    name="line"
                    type="number"
                    min={1}
                    defaultValue={editing.line}
                  />
                </label>
              </fieldset>
              <Textarea
                ref={input}
                name="body"
                required
                maxLength={65536}
                placeholder="Write a comment…"
                aria-label="Review comment"
                defaultValue={editing.body}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
                    e.currentTarget.form?.requestSubmit()
                }}
              />
              {invalid && (
                <p role="alert" className="text-compact text-destructive">
                  {invalid}
                </p>
              )}
              <DialogFooter>
                {editing.body && (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      onChange(editing, "")
                      setEditing(null)
                      setInvalid("")
                    }}
                  >
                    Remove
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditing(null)
                    setInvalid("")
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit">
                  {editing.body ? "Save comment" : "Add to review"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
