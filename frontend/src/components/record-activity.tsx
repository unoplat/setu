import * as React from "react"
import { useQueryClient, type QueryKey } from "@tanstack/react-query"
import { useLocation } from "@tanstack/react-router"
import {
  ArrowUpIcon,
  CornerDownLeftIcon,
  ExternalLinkIcon,
  PencilIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import { HotkeyText } from "@/components/hotkey-hint"
import { RelativeTime } from "@/components/relative-time"
import type { EditorFlavour } from "@/components/create-project/description-extensions"
import type { CommentEditorHandle } from "@/components/milestones/comment-editor"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { RailGroup } from "@/components/record-detail"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAccess } from "@/lib/access"
import type { Assignee } from "@/lib/assignees"
import {
  useActivity,
  useActivityRealtime,
  type Activity,
  type ActivityEntry,
  type ActivityQuote,
} from "@/lib/activity"
import { useCurrentUser } from "@/lib/auth"
import {
  useCommand,
  useScope,
  type CommandId,
  type CommandScope,
} from "@/lib/commands"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { EDIT_ON_GITHUB_MESSAGE } from "@/lib/github"
import { useFrappePost, useInvalidate } from "@/lib/frappe-query"
import { commentFromHash } from "@/lib/inbox"
import { cn } from "@/lib/utils"

// Loaded lazily with the rest of the editor, the largest dependency.
const CommentEditor = React.lazy(
  () => import("@/components/milestones/comment-editor")
)
const DescriptionView = React.lazy(
  () => import("@/components/create-project/description-view")
)

/**
 * Paper: 06d, 07d and 09. One timeline (setu/api/timeline.py), shown in two
 * places: its comments close the content column in the order they were
 * written, with the comment box under them, so a new comment lands right above
 * where it was written; everything else is the rail's Activity log, newest
 * first. Comments are Frappe Comment records, so they show on the record in
 * Desk too and @mentions notify people.
 *
 * Paper: Comments 01 to 04. Comments stay flat, never threads: a reply quotes
 * one whole comment, which the server copies into it when it is posted.
 */

/** Where one kind of record reads its timeline and posts its comments. */
export interface ActivitySource {
  /** The backing DocType whose realtime document room we subscribe to. */
  doctype: string
  /** The whitelisted method that returns the timeline. */
  method: string
  /** The whitelisted method that posts a comment. */
  commentMethod: string
  /** The whitelisted method that edits the signed-in user's comment. */
  updateCommentMethod: string
  /** The whitelisted method that deletes the signed-in user's comment. */
  deleteCommentMethod: string
  /** The timeline's query key, which the page invalidates after a save. */
  key: (name: string) => QueryKey
  /** Record and related queries refreshed by this document's events. */
  dataKeys: (name: string, project: string | null) => readonly QueryKey[]
  /** The comment box's own scope, and the command that posts from it. */
  commentScope: CommandScope
  commentCommand: CommandId
  /** What the "created" line names ("this module"). */
  createdLabel: string
  privateImagesOnly?: boolean
}

interface UpdatedComment {
  name: string
  content: string
  modified: string
  edited: boolean
}

export type DiscussionHandle = { focus: () => void; cancelQuote: () => boolean }

type RecordCommentsProps = {
  discussion?: React.Ref<DiscussionHandle>
  closed?: boolean
  unread?: { after: string | null; viewer: string | null }
  createTask?: (comment: ActivityEntry) => void
  /** The record's name (its id). */
  record: string
  project?: string | null
  source: ActivitySource
  /** Disallow private image uploads (GitHub-synced tasks and subtasks). */
  publicImagesOnly?: boolean
  /**
   * `github` on Tasks: comments are written and shown with only what a GitHub
   * comment draws (githubExtensions).
   */
  flavour?: EditorFlavour
}

// The description and earlier comments can grow after the first layout as
// editors, diagrams and images load. Watch their shared containers, not just
// the target: its position can change without its own size changing.
function followWhileLoading(target: HTMLElement, onCenter: () => void) {
  const controller = new AbortController()
  let scrollY = window.scrollY
  let documentTop: number
  const observer = new ResizeObserver(() => {
    if (!target.isConnected) return stop()
    // An instant jump can't keep moving after the reader takes over.
    target.scrollIntoView({ block: "center", behavior: "instant" })
    scrollY = window.scrollY
    documentTop = target.getBoundingClientRect().top + scrollY
    onCenter()
  })
  for (let el: HTMLElement | null = target; el; el = el.parentElement) {
    observer.observe(el)
  }

  const timeout = window.setTimeout(stop, 8000)
  function stop() {
    observer.disconnect()
    controller.abort()
    window.clearTimeout(timeout)
  }
  const options = { capture: true, passive: true, signal: controller.signal }
  for (const event of [
    "wheel",
    "touchstart",
    "pointerdown",
    "keydown",
    "click",
  ]) {
    window.addEventListener(event, stop, options)
  }
  // A scrollbar drag can skip pointer events. A pending layout shift can
  // also fire scroll, but it moves the target within the document.
  window.addEventListener(
    "scroll",
    () => {
      if (
        window.scrollY !== scrollY &&
        Math.abs(
          target.getBoundingClientRect().top + window.scrollY - documentTop
        ) < 1
      ) {
        stop()
      }
    },
    options
  )
  return stop
}

/** Whether the reader is already typing somewhere. */
function isTyping() {
  const el = document.activeElement
  return (
    el instanceof HTMLElement &&
    (el.isContentEditable || el.matches("input, textarea, select"))
  )
}

/** The timeline's comments and the comment box, closing the content column. */
export function RecordComments(props: RecordCommentsProps) {
  // Keyed on doctype + record so reply, inline edit, delete, and composer state
  // genuinely reset on record switch even if a caller keeps this mounted.
  return (
    <RecordCommentsSection
      key={`${props.source.doctype}:${props.record}`}
      {...props}
    />
  )
}

function RecordCommentsSection({
  record,
  project = null,
  discussion,
  closed = false,
  unread,
  createTask,
  source,
  publicImagesOnly = false,
  flavour = "full",
}: RecordCommentsProps) {
  const queryClient = useQueryClient()
  const revalidate = useInvalidate()
  const { data, error, isLoading, refetch } = useActivity(
    source.method,
    record,
    source.key(record)
  )
  // One document subscription refreshes both the timeline and the record
  // behind its form. Parent docinfo events also change subtask lists. Keep
  // the form and composer mounted so pending edits and comments survive.
  const refresh = React.useCallback(
    () =>
      Promise.all([
        refetch(),
        ...source.dataKeys(record, project).map((key) => revalidate(key)),
      ]),
    [refetch, revalidate, source, record, project]
  )
  useActivityRealtime(source.doctype, record, refresh)
  const activity = data?.message

  // The server sends newest first; comments read oldest first.
  const comments = (activity?.entries ?? [])
    .filter((entry) => entry.kind === "comment")
    .toReversed()

  // The comment being replied to. Reply on another comment swaps it; it drops
  // away if that comment is deleted meanwhile.
  const [reply, setReply] = React.useState<string | null>(null)
  const replyEntry = reply
    ? comments.find((entry) => entry.id === reply)
    : undefined
  const editor = React.useRef<CommentEditorHandle>(null)
  React.useImperativeHandle(
    discussion,
    () => ({
      focus: () => editor.current?.focus(),
      cancelQuote: () => {
        if (!replyEntry) return false
        setReply(null)
        return true
      },
    }),
    [replyEntry]
  )

  // The comment being edited inline. Drops away if deleted elsewhere, and
  // resets via RecordComments's record key when switching records.
  const [editing, setEditing] = React.useState<string | null>(null)
  const editingId =
    editing && comments.some((entry) => entry.id === editing) ? editing : null

  // Tracks whether the currently open CommentEditBox has unsaved edits.
  const editDirty = React.useRef<{ id: string; dirty: boolean }>({
    id: "",
    dirty: false,
  })
  // Deferred edit transition awaiting confirmation when the active draft is dirty.
  const [pendingEdit, setPendingEdit] = React.useState<{
    next: string | null
  } | null>(null)
  const pendingDiscard = editingId ? pendingEdit : null
  useScope("confirm", Boolean(pendingDiscard))

  function requestEditChange(next: string | null) {
    if (next === editingId) return
    const isDirty =
      editingId !== null &&
      editDirty.current.id === editingId &&
      editDirty.current.dirty
    if (isDirty) {
      setPendingEdit({ next })
      return
    }
    editDirty.current = { id: next ?? "", dirty: false }
    setPendingEdit(null)
    setEditing(next)
  }

  function confirmDiscardEdit() {
    if (!pendingDiscard) return
    const next = pendingDiscard.next
    editDirty.current = { id: next ?? "", dirty: false }
    setPendingEdit(null)
    setEditing(next)
  }

  // The comment awaiting delete confirmation.
  const [deleting, setDeleting] = React.useState<ActivityEntry | null>(null)
  const deleteComment = useFrappePost<{ message: { name: string } }>(
    source.deleteCommentMethod
  )

  // "Jump to original" scrolls to the quoted comment and briefly marks it.
  const list = React.useRef<HTMLOListElement>(null)
  const [flashed, setFlashed] = React.useState<string | null>(null)
  const flashTimer = React.useRef<number>(undefined)
  React.useEffect(() => () => window.clearTimeout(flashTimer.current), [])

  function findComment(id: string) {
    return list.current?.querySelector<HTMLElement>(
      `[data-comment-id="${CSS.escape(id)}"]`
    )
  }

  function flash(id: string, duration: number) {
    setFlashed(id)
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlashed(null), duration)
  }

  function jumpTo(id: string) {
    const target = findComment(id)
    if (!target) return
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    target.scrollIntoView({
      block: "center",
      behavior: reduceMotion ? "auto" : "smooth",
    })
    target.focus({ preventScroll: true })
    flash(id, 1600)
  }

  // A link to one comment (an Inbox mention: `#comment-<name>`) scrolls to it
  // once the comments are on screen, and marks it a little longer. Each link
  // is followed once; a comment since deleted is said so, on the record.
  const hash = useLocation({ select: (location) => location.hash })
  const linked = commentFromHash(hash)
  const followed = React.useRef<string | null>(null)
  const loaded = Boolean(activity)
  const firstNew =
    unread &&
    comments.find(
      (c) =>
        c.owner !== unread.viewer &&
        (!unread.after || Date.parse(c.creation) > Date.parse(unread.after))
    )?.id
  const divider = React.useRef<HTMLDivElement>(null)
  const scrolled = React.useRef(false)
  React.useEffect(() => {
    if (!firstNew || linked || scrolled.current || !divider.current) return
    return followWhileLoading(divider.current, () => {
      scrolled.current = true
    })
  }, [firstNew, linked])
  React.useEffect(() => {
    if (!linked || !loaded) return
    const key = `${record}:${linked}`
    if (followed.current === key) return
    const target = findComment(linked)
    if (!target) {
      followed.current = key
      toast.info("That comment is no longer available", {
        description: "It may have been deleted.",
      })
      return
    }
    // On a slow load the reader may have started writing: leave them there.
    if (isTyping()) {
      followed.current = key
      return
    }
    return followWhileLoading(target, () => {
      if (followed.current !== key) {
        followed.current = key
        target.focus({ preventScroll: true })
      }
      flash(linked, 2400)
    })
  }, [linked, loaded, record])

  function personOf(user: string) {
    return activity?.users[user] ?? fallbackPerson(user)
  }

  return (
    <section className="flex flex-col gap-3 border-t pt-6">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold">
          {discussion
            ? comments.length === 1
              ? "1 reply"
              : comments.length + " replies"
            : "Comments"}
        </h2>
        {!discussion && comments.length ? (
          <span className="text-xs text-muted-foreground">
            {comments.length}
          </span>
        ) : null}
      </div>

      {isLoading || (!activity && !error) ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
        </div>
      ) : error || !activity ? (
        <p className="text-compact text-muted-foreground">
          {error ? frappeErrorMessage(error) : "Comments could not be loaded."}
        </p>
      ) : comments.length ? (
        <ol ref={list} className="flex flex-col gap-2">
          {comments.map((entry) => (
            <li key={entry.id}>
              {entry.id === firstNew && (
                <div
                  ref={divider}
                  className="my-4 flex items-center gap-3 text-xs font-medium text-sidebar-primary before:h-px before:flex-1 before:bg-current/40 after:h-px after:flex-1 after:bg-current/40"
                >
                  New
                </div>
              )}
              <CommentRow
                closed={closed}
                createTask={createTask}
                record={record}
                project={project}
                source={source}
                entry={entry}
                person={personOf(entry.owner)}
                quotePerson={
                  entry.quote ? personOf(entry.quote.owner) : undefined
                }
                replying={entry.id === replyEntry?.id}
                editing={!closed && entry.id === editingId}
                flashed={entry.id === flashed}
                publicImagesOnly={publicImagesOnly}
                flavour={flavour}
                onReply={() => {
                  setReply(entry.id)
                  editor.current?.focus()
                }}
                onEdit={() => requestEditChange(entry.id)}
                onCancelEdit={() => requestEditChange(null)}
                onEditDirtyChange={(dirty) => {
                  if (editDirty.current.id === entry.id) {
                    editDirty.current = { id: entry.id, dirty }
                  }
                }}
                onSavedEdit={async (updated) => {
                  const key = source.key(record)
                  // A refetch in flight would land over the saved comment.
                  await queryClient.cancelQueries({
                    queryKey: key,
                    exact: true,
                  })
                  queryClient.setQueryData<{ message: Activity }>(
                    key,
                    (current) => {
                      if (!current) return current
                      return {
                        ...current,
                        message: {
                          ...current.message,
                          entries: current.message.entries.map((item) =>
                            item.id === updated.name
                              ? {
                                  ...item,
                                  content: updated.content,
                                  modified: updated.modified,
                                  edited: updated.edited,
                                }
                              : item
                          ),
                        },
                      }
                    }
                  )
                  // A later edit (possibly on another comment) still needs its editor.
                  if (
                    editDirty.current.id === entry.id &&
                    !editDirty.current.dirty
                  ) {
                    editDirty.current = { id: "", dirty: false }
                    setPendingEdit(null)
                    setEditing(null)
                  }
                  void refresh()
                }}
                onDelete={() => setDeleting(entry)}
                onJump={jumpTo}
              />
            </li>
          ))}
        </ol>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        onConfirm={async () => {
          if (!deleting) return
          const targetId = deleting.id
          await deleteComment.call({ name: record, comment: targetId })
          const key = source.key(record)
          // A refetch in flight would restore the deleted comment briefly.
          await queryClient.cancelQueries({ queryKey: key, exact: true })
          queryClient.setQueryData<{ message: Activity }>(key, (current) => {
            if (!current) return current
            return {
              ...current,
              message: {
                ...current.message,
                entries: current.message.entries
                  .filter((item) => item.id !== targetId)
                  .map((item) =>
                    item.quote?.id === targetId
                      ? { ...item, quote: { ...item.quote, id: null } }
                      : item
                  ),
              },
            }
          })
          if (reply === targetId) setReply(null)
          if (editing === targetId) {
            editDirty.current = { id: "", dirty: false }
            setPendingEdit(null)
            setEditing(null)
          }
          void refresh()
          toast.success("Comment deleted")
        }}
      >
        <ConfirmHeader
          tone="destructive"
          icon={<Trash2Icon />}
          title="Delete comment?"
          description={
            deleting?.github?.origin === "Envision"
              ? "This permanently deletes your comment from Envision and queues removal of its copy on GitHub while this task is synced. Any replies quoting it keep their quote."
              : "This permanently deletes your comment. Any replies quoting it keep their quote."
          }
        />
        <ConfirmFooter
          tone="destructive"
          label="Delete comment"
          pendingLabel="Deleting…"
          ready
        />
      </ConfirmDialog>

      <AlertDialog
        open={Boolean(pendingDiscard)}
        onOpenChange={(open) => {
          if (!open) setPendingEdit(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDiscard?.next
                ? "Your edits to this comment haven’t been saved and will be lost if you edit another comment."
                : "Your edits to this comment haven’t been saved and will be lost."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={confirmDiscardEdit}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {closed ? (
        <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
          Restore this message to reply.
        </p>
      ) : (
        <CommentComposer
          record={record}
          project={project}
          source={source}
          editor={editor}
          publicImagesOnly={publicImagesOnly}
          flavour={flavour}
          replyTo={
            replyEntry
              ? {
                  quote: {
                    id: replyEntry.id,
                    owner: replyEntry.owner,
                    creation: replyEntry.creation,
                    // Its own words only; the quote inside it is not carried over.
                    content: replyEntry.content ?? "",
                  },
                  person: personOf(replyEntry.owner),
                }
              : null
          }
          onCancelReply={() => setReply(null)}
          onPosted={() => {
            setReply((current) => (current === reply ? null : current))
            void refresh()
          }}
        />
      )}
    </section>
  )
}

/**
 * The rail's Activity: everything but the comments, newest first, as a dotted
 * line down the rail's last block.
 */
export function RecordActivityLog({
  record,
  source,
}: {
  /** The record's name (its id). */
  record: string
  source: ActivitySource
}) {
  // The same request as the comments, so SWR fetches it once.
  const { data, error, isLoading } = useActivity(
    source.method,
    record,
    source.key(record)
  )
  const activity = data?.message
  const events = (activity?.entries ?? []).filter(
    (entry) => entry.kind !== "comment"
  )

  return (
    <RailGroup className="gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-compact text-muted-foreground">Activity</h2>
        <span className="text-xs text-muted-foreground">Newest first</span>
      </div>

      {isLoading || (!activity && !error) ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : error || !activity ? (
        <p className="text-xs text-muted-foreground">
          {error ? frappeErrorMessage(error) : "Activity could not be loaded."}
        </p>
      ) : (
        <ol className="flex flex-col">
          {events.map((entry, index) => {
            const person =
              activity.users[entry.owner] ?? fallbackPerson(entry.owner)
            const last = index === events.length - 1
            return (
              <li key={entry.id} className="flex gap-2.5">
                <div className="flex w-3 shrink-0 flex-col items-center gap-1 pt-1.5">
                  <div
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      index === 0 ? "bg-sidebar-primary" : "bg-muted-foreground"
                    )}
                  />
                  {last ? null : <div className="w-px grow bg-border" />}
                </div>
                <div
                  className={cn(
                    "flex min-w-0 grow flex-col gap-0.5",
                    !last && "pb-3.5"
                  )}
                >
                  <p className="text-compact">{eventText(entry, source)}</p>
                  <p className="text-xs text-muted-foreground">
                    {person.full_name || person.name} ·{" "}
                    <RelativeTime value={entry.creation} />
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </RailGroup>
  )
}

/** One event's line, with who did it on the line under it. */
function eventText(entry: ActivityEntry, source: ActivitySource) {
  if (entry.kind === "created") return `Created ${source.createdLabel}`
  if (entry.kind === "change") return `Changed ${entry.content ?? ""}`
  return entry.content
}

function CommentComposer({
  record,
  source,
  editor,
  publicImagesOnly,
  flavour,
  replyTo,
  onCancelReply,
  onPosted,
  project,
}: {
  record: string
  project: string | null
  source: ActivitySource
  editor: React.Ref<CommentEditorHandle>
  publicImagesOnly: boolean
  flavour: EditorFlavour
  /** The comment this one will quote, if it is a reply. */
  replyTo: { quote: ActivityQuote; person: Assignee } | null
  onCancelReply: () => void
  onPosted: () => void
}) {
  const { currentUser } = useCurrentUser()
  const { access } = useAccess(currentUser)
  // The editor stays writable while posting. Only remount the submitted draft.
  const [draft, setDraft] = React.useState({ key: 0, content: "" })
  const { content } = draft
  const [focused, setFocused] = React.useState(false)
  const post = useFrappePost<{ message: { name: string } }>(
    source.commentMethod
  )

  const canPost = content !== "" && !post.loading

  async function submit() {
    if (!canPost) return
    const response = await post
      .call({ name: record, content, reply_to: replyTo?.quote.id })
      .catch(() => null)
    if (!response) return
    setDraft((current) =>
      current === draft ? { key: current.key + 1, content: "" } : current
    )
    onPosted()
    toast.success("Comment posted")
  }

  useScope(source.commentScope, focused)
  useCommand(source.commentCommand, () => void submit(), {
    enabled: focused && canPost,
  })

  const me: Assignee = {
    name: currentUser ?? "",
    full_name: access?.fullName ?? currentUser ?? "",
    user_image: access?.userImage ?? null,
  }

  return (
    <div
      className={cn(
        "flex items-start gap-3",
        source.commentScope === "message-comment" &&
          "max-md:sticky max-md:bottom-0 max-md:z-10 max-md:bg-background max-md:py-2 max-md:pb-safe-bottom"
      )}
    >
      <div className="flex h-11 w-7 shrink-0 items-center justify-center">
        <AssigneeAvatar person={me} />
      </div>
      <div className="flex min-w-0 grow flex-col gap-2">
        <React.Suspense fallback={<Skeleton className="h-11 rounded-lg" />}>
          <CommentEditor
            key={draft.key}
            ref={editor}
            privateImagesOnly={source.privateImagesOnly}
            project={project}
            publicImagesOnly={publicImagesOnly}
            flavour={flavour}
            header={
              replyTo ? (
                <div className="px-3.5 pt-3.5">
                  <CommentQuote
                    quote={replyTo.quote}
                    person={replyTo.person}
                    flavour={flavour}
                    action={
                      <QuoteAction label="Remove quote" onClick={onCancelReply}>
                        <XIcon />
                      </QuoteAction>
                    }
                  />
                </div>
              ) : null
            }
            onChange={(content) =>
              setDraft((current) => ({ ...current, content }))
            }
            onFocusChange={setFocused}
          />
        </React.Suspense>
        {replyTo ? (
          <p className="text-xs/4.5 text-muted-foreground">
            Reply on a different comment to quote it instead.
          </p>
        ) : null}
        {/* One line until it is being written in (09). */}
        <div
          className={
            focused || content !== "" || post.error || replyTo
              ? "flex items-center justify-end gap-2.5"
              : "hidden"
          }
        >
          {post.error ? (
            <p className="me-auto text-xs text-destructive" role="alert">
              {frappeErrorMessage(post.error)}
            </p>
          ) : null}
          <span className="text-xs text-muted-foreground max-md:hidden">
            <HotkeyText command={source.commentCommand} /> to comment
          </span>
          {replyTo ? (
            <Button
              type="button"
              variant="ghost"
              className="h-8 px-3 text-compact text-muted-foreground"
              onClick={onCancelReply}
            >
              Cancel
            </Button>
          ) : null}
          <Button
            type="button"
            className="h-8 px-3.5 text-compact font-semibold max-md:h-11"
            disabled={!canPost}
            onClick={() => void submit()}
          >
            {post.loading
              ? "Posting…"
              : source.commentScope === "message-comment"
                ? "Post reply"
                : "Comment"}
          </Button>
        </div>
      </div>
    </div>
  )
}

function CommentEditBox({
  record,
  project,
  entry,
  source,
  publicImagesOnly,
  flavour,
  onDirtyChange,
  onCancel,
  onSaved,
}: {
  record: string
  project: string | null
  entry: ActivityEntry
  source: ActivitySource
  publicImagesOnly: boolean
  flavour: EditorFlavour
  onDirtyChange: (dirty: boolean) => void
  onCancel: () => void
  onSaved: (updated: UpdatedComment) => void | Promise<void>
}) {
  const [content, setContent] = React.useState(entry.content ?? "")
  const latestContent = React.useRef(content)
  // Once a save lands, compare further changes with it, not the mount-time HTML.
  const savedContent = React.useRef<string | null>(null)
  const [dirty, setDirty] = React.useState(false)
  function markDirty(value: boolean) {
    setDirty(value)
    onDirtyChange(value)
  }
  const [focused, setFocused] = React.useState(false)
  const update = useFrappePost<{ message: UpdatedComment }>(
    source.updateCommentMethod
  )

  const canSave = dirty && content !== "" && !update.loading

  async function submit() {
    if (!canSave) return
    const response = await update
      .call({ name: record, comment: entry.id, content })
      .catch(() => null)
    if (!response) return
    savedContent.current = content
    markDirty(latestContent.current !== content)
    await onSaved(response.message)
    toast.success("Comment updated")
  }

  useScope(source.commentScope, focused)
  useCommand(source.commentCommand, () => void submit(), {
    enabled: focused && canSave,
  })

  return (
    <div
      className="flex flex-col gap-2"
      onKeyDownCapture={(event) => {
        if (
          event.key === "Escape" &&
          !update.loading &&
          !document.querySelector("[data-richtext-portal]")
        ) {
          event.preventDefault()
          onCancel()
        }
      }}
    >
      <React.Suspense fallback={<Skeleton className="h-16 rounded-lg" />}>
        <CommentEditor
          initialContent={entry.content ?? ""}
          privateImagesOnly={source.privateImagesOnly}
          autoFocus
          label="Edit comment"
          placeholder="Edit comment… Type / for formatting, @ to mention"
          project={project}
          publicImagesOnly={publicImagesOnly}
          flavour={flavour}
          onChange={(html, isDirty) => {
            latestContent.current = html
            markDirty(
              savedContent.current === null
                ? isDirty
                : html !== savedContent.current
            )
            setContent(html)
          }}
          onFocusChange={setFocused}
        />
      </React.Suspense>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {update.error ? (
          <p className="me-auto text-xs text-destructive" role="alert">
            {frappeErrorMessage(update.error)}
          </p>
        ) : null}
        <span className="text-xs text-muted-foreground max-md:hidden">
          <HotkeyText command={source.commentCommand} /> to save
        </span>
        <Button
          type="button"
          variant="ghost"
          className="h-8 px-3 text-compact text-muted-foreground"
          disabled={update.loading}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          className="h-8 px-3.5 text-compact font-semibold"
          disabled={!canSave}
          onClick={() => void submit()}
        >
          {update.loading ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  )
}

function CommentRow({
  closed,
  createTask,
  record,
  project,
  source,
  entry,
  person,
  quotePerson,
  replying,
  editing,
  flashed,
  publicImagesOnly,
  flavour,
  onReply,
  onEdit,
  onCancelEdit,
  onEditDirtyChange,
  onSavedEdit,
  onDelete,
  onJump,
}: {
  closed: boolean
  createTask?: (comment: ActivityEntry) => void
  record: string
  project: string | null
  source: ActivitySource
  entry: ActivityEntry
  person: Assignee
  /** Who wrote the comment this one quotes. */
  quotePerson?: Assignee
  /** The comment box is quoting this comment. */
  replying: boolean
  /** This comment is open in its inline editor. */
  editing: boolean
  /** Just reached through "Jump to original", or a link to it. */
  flashed: boolean
  publicImagesOnly: boolean
  flavour: EditorFlavour
  onReply: () => void
  onEdit: () => void
  onCancelEdit: () => void
  onEditDirtyChange: (dirty: boolean) => void
  onSavedEdit: (updated: UpdatedComment) => void | Promise<void>
  onDelete: () => void
  onJump: (id: string) => void
}) {
  const quote = entry.quote
  const github = entry.github
  const fromGitHub = github?.origin === "GitHub"
  const githubAuthor =
    fromGitHub && github.author_login ? `@${github.author_login}` : null
  return (
    <article
      id={`comment-${entry.id}`}
      data-comment-id={entry.id}
      tabIndex={-1}
      className={cn(
        "-mx-2 flex items-start gap-3 rounded-lg px-2 py-2 transition-colors duration-500 outline-none",
        flashed && "bg-muted"
      )}
    >
      <div className="flex w-7 shrink-0 justify-center">
        <AssigneeAvatar person={person} />
      </div>
      <div className="flex min-w-0 grow flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
          <span className="text-compact font-semibold text-foreground">
            {githubAuthor ?? (person.full_name || person.name)}
          </span>
          <RelativeTime value={entry.creation} />
          {entry.edited ? (
            entry.modified ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      className="cursor-default rounded-sm text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    />
                  }
                >
                  · Edited
                </TooltipTrigger>
                <TooltipContent>
                  Edited <RelativeTime value={entry.modified} />
                </TooltipContent>
              </Tooltip>
            ) : (
              <span className="text-xs text-muted-foreground">· Edited</span>
            )
          ) : null}
          {fromGitHub ? (
            <span>on GitHub</span>
          ) : github?.url ? (
            <a
              href={github.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
            >
              Synced to GitHub
              <ExternalLinkIcon
                aria-hidden="true"
                className="size-3 shrink-0"
              />
              <span className="sr-only">(opens GitHub)</span>
            </a>
          ) : null}
        </p>
        {quote ? (
          <CommentQuote
            className="my-1"
            quote={quote}
            person={quotePerson ?? fallbackPerson(quote.owner)}
            flavour={flavour}
            action={
              // A deleted original keeps its quote but has nowhere to jump.
              quote.id ? (
                <QuoteAction
                  label="Jump to original"
                  onClick={() => quote.id && onJump(quote.id)}
                >
                  <ArrowUpIcon />
                </QuoteAction>
              ) : null
            }
          />
        ) : null}
        {editing ? (
          <CommentEditBox
            key={entry.id}
            record={record}
            project={project}
            entry={entry}
            source={source}
            publicImagesOnly={publicImagesOnly}
            flavour={flavour}
            onDirtyChange={onEditDirtyChange}
            onCancel={onCancelEdit}
            onSaved={onSavedEdit}
          />
        ) : (
          <>
            <CommentBody content={entry.content ?? ""} flavour={flavour} />
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {fromGitHub ? (
                github.url ? (
                  <a
                    href={github.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    Edit or delete on GitHub
                    <ExternalLinkIcon
                      aria-hidden="true"
                      className="size-3 shrink-0"
                    />
                    <span className="sr-only">(opens GitHub)</span>
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Edit or delete on GitHub
                  </span>
                )
              ) : null}
              <div className="ms-auto flex flex-wrap items-center gap-1 max-md:*:min-h-11">
                {createTask && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground"
                    onClick={() => createTask(entry)}
                  >
                    Create task…
                  </Button>
                )}
                {!closed && entry.can_edit ? (
                  github?.edit_on_github ? (
                    // Disabled buttons get no pointer events, so the tooltip
                    // sits on a focusable wrapper.
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <span
                            tabIndex={0}
                            className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                          />
                        }
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-muted-foreground"
                          disabled
                          tabIndex={-1}
                        >
                          <PencilIcon data-icon="inline-start" />
                          Edit
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{EDIT_ON_GITHUB_MESSAGE}</TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-muted-foreground"
                      onClick={onEdit}
                    >
                      <PencilIcon data-icon="inline-start" />
                      Edit
                    </Button>
                  )
                ) : null}
                {!closed && entry.can_delete ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={onDelete}
                  >
                    <Trash2Icon data-icon="inline-start" />
                    Delete
                  </Button>
                ) : null}
                {!closed && (
                  <Button
                    type="button"
                    variant={replying ? "outline" : "ghost"}
                    size="xs"
                    className={cn(!replying && "text-muted-foreground")}
                    aria-pressed={replying}
                    onClick={onReply}
                  >
                    <CornerDownLeftIcon data-icon="inline-start" />
                    {replying ? "Replying" : "Reply"}
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </article>
  )
}

/**
 * One whole comment, quoted: in the comment box while replying, and above the
 * reply once it is posted. A long comment is clipped to three lines.
 */
function CommentQuote({
  quote,
  person,
  flavour,
  action,
  className,
}: {
  quote: ActivityQuote
  person: Assignee
  flavour: EditorFlavour
  /** The 24px slot at the end of the header: remove, or jump to original. */
  action?: React.ReactNode
  className?: string
}) {
  return (
    <blockquote
      className={cn(
        "flex flex-col gap-1 border-s-[3px] border-ring py-0.5 ps-3",
        className
      )}
    >
      <div className="flex min-h-6 items-center gap-2">
        <span className="truncate text-compact font-semibold">
          {person.full_name || person.name}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          <RelativeTime value={quote.creation} />
        </span>
        {action ? (
          <span className="ms-auto flex shrink-0">{action}</span>
        ) : null}
      </div>
      <CommentBody
        content={quote.content}
        flavour={flavour}
        className="line-clamp-3 text-muted-foreground"
      />
    </blockquote>
  )
}

/**
 * A posted comment's (or a quote's) HTML. On Tasks it is drawn by a read-only
 * editor in the GitHub flavour, as DescriptionView draws a description, so
 * Mermaid diagrams, formulas, alerts and check lists show as they were
 * written; elsewhere it is the HTML as Frappe kept it.
 */
function CommentBody({
  content,
  flavour,
  className,
}: {
  content: string
  flavour: EditorFlavour
  className?: string
}) {
  // Frappe sanitises every Comment's HTML when it is saved (Comment.validate
  // → sanitize_html), as Desk relies on too; a quote is sanitised again when
  // it is copied.
  const html = (
    <div
      className={cn("envision-comment", className)}
      dangerouslySetInnerHTML={{ __html: content }}
    />
  )
  if (flavour !== "github") return html
  return (
    <React.Suspense fallback={html}>
      <DescriptionView
        value={content}
        flavour="github"
        label="Comment"
        layout="comment-body"
        className={className}
      />
    </React.Suspense>
  )
}

/** The quote's icon button, named by its tooltip. */
function QuoteAction({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground hover:text-foreground"
            aria-label={label}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function fallbackPerson(name: string): Assignee {
  return { name, full_name: name, user_image: null }
}
