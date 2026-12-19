import * as React from "react"
import { useLinkProps } from "@tanstack/react-router"
import { format } from "date-fns"
import { CheckIcon, FileTextIcon, PinIcon } from "lucide-react"
import { toast } from "sonner"
import { ReadOnlyDescription } from "@/components/detail-properties"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { ProjectHeader } from "@/components/project-header"
import {
  RecordActivityLog,
  RecordComments,
  type ActivitySource,
  type DiscussionHandle,
} from "@/components/record-activity"
import { DetailLayout, DetailHead, RailGroup } from "@/components/record-detail"
import { RelativeTime } from "@/components/relative-time"
import { usePaletteOpen } from "@/components/search/store"
import { CreateTaskSheet } from "@/components/tasks/create-task-sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useIsMobile } from "@/hooks/use-mobile"
import type { ActivityEntry } from "@/lib/activity"
import { useCurrentUser } from "@/lib/auth"
import { useCommand, useScope, useScopeStack } from "@/lib/commands"
import { usePageCommand } from "@/lib/command-actions"
import { useInvalidate } from "@/lib/frappe-query"
import { commentHash } from "@/lib/inbox"
import { messageApi, type MessageDetail } from "@/lib/messages"
import { queryKeys } from "@/lib/query-keys"
import { plainTextToHtml } from "@/lib/todos"
import { MessageMenu, MessageDialogs } from "./message-actions"
import { showFailure, useMessageActions } from "./use-message-actions"
import { MessageComposer } from "./message-composer"

const activity: ActivitySource = {
  doctype: "Board Message",
  method: messageApi + "get_message_activity",
  commentMethod: messageApi + "add_message_comment",
  updateCommentMethod: messageApi + "update_message_comment",
  deleteCommentMethod: messageApi + "delete_message_comment",
  key: queryKeys.messages.activity,
  dataKeys: (name, project) => [
    queryKeys.messages.detail(name),
    queryKeys.messages.unreadCounts,
    ...(project ? [queryKeys.messages.lists(project)] : []),
  ],
  commentScope: "message-comment",
  commentCommand: "message.comment",
  createdLabel: "this message",
  privateImagesOnly: true,
}

export function MessageScreen({
  message: m,
  back,
}: {
  message: MessageDetail
  back: () => void
}) {
  const mobile = useIsMobile()
  const { currentUser } = useCurrentUser()
  const invalidate = useInvalidate()
  const [editRequested, setEditing] = React.useState(false)
  const editing = editRequested && m.can_edit
  const [task, setTask] = React.useState<{
    subject: string
    description: string
  }>()
  const actions = useMessageActions(back)
  const discussion = React.useRef<DiscussionHandle>(null)
  // Keep the snapshot through the read POST and every realtime refresh.
  const [unread] = React.useState(() =>
    m.is_unread && m.unread_comment_count > 0
      ? { after: m.previous_last_read_at, viewer: currentUser }
      : undefined
  )
  const marked = React.useRef(false)
  React.useEffect(() => {
    if (marked.current) return
    marked.current = true
    void actions.markRead(m).catch(showFailure)
  }, [actions, m])
  const { href } = useLinkProps({
    to: "/projects/$name/messages/$message",
    params: { name: m.project, message: m.name },
  })
  function createTask(comment?: ActivityEntry) {
    const url = new URL(href ?? "", window.location.origin)
    if (comment) url.hash = commentHash(comment.id)
    const excerpt = comment
      ? new DOMParser()
          .parseFromString(comment.content ?? "", "text/html")
          .body.textContent.slice(0, 400)
      : m.summary
    const link = document.createElement("a")
    link.href = url.href
    link.textContent = comment
      ? "Open reply on Message Board"
      : "Open message on Message Board"
    setTask({
      subject: m.title,
      description: plainTextToHtml(excerpt) + "<p>" + link.outerHTML + "</p>",
    })
  }
  const edit = () => setEditing(true)
  const follow = () => void actions.follow(m).catch(showFailure)
  const inComment = useScopeStack().includes("message-comment")
  const palette = usePaletteOpen()
  useScope("message")
  useCommand(
    "message.back",
    () => {
      if (!discussion.current?.cancelQuote()) back()
    },
    { enabled: !editing && !inComment && !palette }
  )
  usePageCommand("message.edit", edit, !editing && m.can_edit)
  usePageCommand("message.toggleFollow", follow, !editing)
  usePageCommand(
    "message.togglePin",
    () => void actions.pin(m),
    !editing && m.can_pin
  )
  usePageCommand(
    "message.archive",
    () => void actions.archive(m),
    !editing && m.can_archive
  )
  usePageCommand("message.markUnread", () => void actions.read(m), !editing)
  usePageCommand(
    "message.reply",
    () => discussion.current?.focus(),
    !editing && !m.is_archived
  )
  usePageCommand("message.createTask", () => createTask(), !editing)
  const followButton = (
    <Button
      variant="outline"
      className="max-md:h-11"
      aria-pressed={m.is_following}
      onClick={follow}
    >
      {m.is_following ? (
        <>
          <CheckIcon />
          Following
        </>
      ) : (
        "Follow"
      )}
    </Button>
  )
  const rail = (
    <>
      <RailGroup label="Properties" className="gap-3">
        <dl className="grid min-w-0 grid-cols-[5.5rem_1fr] gap-y-4 text-compact wrap-anywhere [&>dt]:text-muted-foreground">
          <dt>Project</dt>
          <dd>{m.project_name}</dd>
          <dt>Category</dt>
          <dd>{m.category || "None"}</dd>
          <dt>Tags</dt>
          <dd className="flex min-w-0 flex-wrap gap-1">
            {m.tags.length
              ? m.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="max-w-full">
                    <span className="truncate">{tag}</span>
                  </Badge>
                ))
              : "None"}
          </dd>
          <dt>Author</dt>
          <dd>{m.author.full_name || m.author.name}</dd>
          <dt>Posted</dt>
          <dd>{format(new Date(m.creation), "PPp")}</dd>
          {m.edited_at && (
            <>
              <dt>Edited</dt>
              <dd>{format(new Date(m.edited_at), "PPp")}</dd>
            </>
          )}
          <dt>Last activity</dt>
          <dd>
            <RelativeTime value={m.last_activity_at} />
          </dd>
        </dl>
      </RailGroup>
      <RailGroup
        label={`Followers (${m.followers.length})`}
        className="items-start gap-2"
      >
        <ul className="flex flex-wrap gap-1">
          {m.followers.map((p) => (
            <li key={p.name} title={p.full_name || p.name}>
              <AssigneeAvatar
                person={{ ...p, full_name: p.full_name ?? "" }}
                className="size-8"
              />
              <span className="sr-only">{p.full_name || p.name}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          {m.is_following
            ? "You’ll get replies in your Inbox."
            : "Follow to get replies in your Inbox."}
        </p>
        {followButton}
      </RailGroup>
      <details className="border-t pt-4">
        <summary className="cursor-pointer text-sm font-medium max-md:min-h-11">
          Activity
        </summary>
        <RecordActivityLog record={m.name} source={activity} />
      </details>
    </>
  )
  return (
    <>
      <ProjectHeader
        name={m.project}
        projectName={m.project_name}
        section="Message Board"
        page={{
          title: m.title,
          id: m.name,
          sectionTo: "/projects/$name/messages",
        }}
      >
        {editing ? (
          <span className="text-sm text-muted-foreground">Editing</span>
        ) : (
          <>
            {followButton}
            {m.can_edit && (
              <Button variant="ghost" className="max-md:h-11" onClick={edit}>
                Edit
              </Button>
            )}
            <MessageMenu
              row={m}
              actions={actions}
              createTask={() => createTask()}
            />
          </>
        )}
      </ProjectHeader>
      <main className="flex min-h-0 flex-1 flex-col">
        <DetailLayout
          rail={
            mobile ? (
              <details className="order-1 min-w-0">
                <summary className="min-h-11 cursor-pointer text-sm font-medium">
                  Details and followers
                </summary>
                <div className="flex flex-col gap-5">{rail}</div>
              </details>
            ) : (
              rail
            )
          }
        >
          {editing ? (
            <MessageComposer
              message={m}
              project={m.project}
              projectName={m.project_name}
              onClose={() => setEditing(false)}
              onSaved={() => {
                setEditing(false)
                toast.success("Message updated")
              }}
            />
          ) : (
            <DetailHead>
              {m.is_archived && (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3 text-sm">
                  This message is archived.
                  {m.can_archive && (
                    <Button
                      variant="outline"
                      onClick={() => void actions.archive(m)}
                    >
                      Restore
                    </Button>
                  )}
                </div>
              )}
              <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere md:text-3xl">
                {m.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <AssigneeAvatar
                  person={{ ...m.author, full_name: m.author.full_name ?? "" }}
                  className="size-8"
                />
                <span className="font-medium wrap-anywhere text-foreground">
                  {m.author.full_name || m.author.name}
                </span>
                <RelativeTime value={m.creation} />
                {m.edited_at && (
                  <span title={format(new Date(m.edited_at), "PPpp")}>
                    · Edited
                  </span>
                )}
                {m.is_pinned && (
                  <Badge variant="outline">
                    <PinIcon />
                    Pinned
                  </Badge>
                )}
                {m.category && <Badge variant="secondary">{m.category}</Badge>}
              </div>
              <div className="mt-3 min-w-0 overflow-x-auto wrap-anywhere [&_img]:max-w-full">
                <ReadOnlyDescription value={m.content} />
              </div>
              {!!m.attachments.length && (
                <div className="flex flex-wrap gap-2">
                  {m.attachments.map((a) => (
                    <a
                      key={a.name}
                      href={a.file_url}
                      download={a.file_name}
                      className="flex max-w-full items-center gap-2 rounded-full border px-3 py-2 text-xs hover:bg-muted max-md:min-h-11"
                    >
                      <FileTextIcon className="size-4 shrink-0" />
                      <span className="truncate">{a.file_name}</span>
                      {a.file_size !== null && (
                        <span className="shrink-0 text-muted-foreground">
                          {Math.ceil(a.file_size / 1024)} KB
                        </span>
                      )}
                    </a>
                  ))}
                </div>
              )}
            </DetailHead>
          )}
          <div hidden={editing} className="order-2 min-w-0">
            <RecordComments
              discussion={discussion}
              closed={m.is_archived}
              unread={unread}
              record={m.name}
              source={activity}
              project={m.project}
              createTask={createTask}
            />
          </div>
        </DetailLayout>
      </main>
      {task && (
        <CreateTaskSheet
          project={m.project}
          projectName={m.project_name}
          status="Open"
          initial={task}
          open
          onOpenChange={(open) => {
            if (!open) setTask(undefined)
          }}
          onCreated={() => invalidate(queryKeys.tasks.all)}
        />
      )}
      <MessageDialogs actions={actions} />
    </>
  )
}
