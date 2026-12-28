import * as React from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import {
  MessageSquareIcon,
  MessageSquareTextIcon,
  PinIcon,
  PlusIcon,
} from "lucide-react"
import { toast } from "sonner"
import {
  PageEmptyHeader,
  PageEmptyTitle,
  PageEmptyIcon,
  PageEmptyDescription,
} from "@/components/app-ui/page-empty"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { ProjectHeader } from "@/components/project-header"
import { RelativeTime } from "@/components/relative-time"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty } from "@/components/ui/empty"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { useCurrentUser } from "@/lib/auth"
import { useCommand, useScope } from "@/lib/commands"
import { usePageCommand } from "@/lib/command-actions"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappeDoc } from "@/lib/frappe-query"
import {
  useBoardCounts,
  useMessages,
  type MessageRow,
  type BoardFilters,
} from "@/lib/messages"
import { BoardControls } from "./board-filters"
import { MessageMenu, MessageDialogs } from "./message-actions"
import { showFailure, useMessageActions } from "./use-message-actions"
import { useDebounce } from "@/hooks/use-debounce"
import { MessageComposer } from "./message-composer"
import { readDraft } from "./draft"

// The list scrolls inside the shell, not the window. Remember its place
// across the trip into a thread, including Back from a filtered search.
let lastList: { key: string; top: number } | undefined

export function MessageBoard({
  project,
  filters,
  onChange,
}: {
  project: string
  filters: BoardFilters
  onChange: (next: BoardFilters) => void
}) {
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  const { data: doc } = useFrappeDoc<{ project_name: string }>(
    "Project",
    project
  )
  const projectName = doc?.project_name ?? project
  const q = useDebounce(filters.q ?? "", 250)
  const { data, error, refetch } = useMessages(project, {
    ...filters,
    q: q || undefined,
  })
  const filtered = Boolean(
    filters.q ||
    filters.tag ||
    filters.author ||
    filters.category ||
    filters.from ||
    filters.to
  )
  const { data: all } = useMessages(
    project,
    { archived: filters.archived },
    filtered
  )
  const rows = (data?.message ?? []).filter(
    (m) => filters.archived || !m.is_archived
  )
  const pins = rows
    .filter((m) => m.is_pinned && !m.is_archived)
    .sort((a, b) => Date.parse(b.creation) - Date.parse(a.creation))
  const other = rows.filter((m) => !m.is_pinned || m.is_archived)
  const { data: counts } = useBoardCounts()
  const actions = useMessageActions()
  const [adding, setAdding] = React.useState(false)
  const [posted, setPosted] = React.useState("")
  const draftKey = `envision:board-draft:${currentUser}:${project}`
  const draft = React.useMemo(
    () => !adding && !!readDraft(draftKey),
    [adding, draftKey]
  )
  const main = React.useRef<HTMLElement>(null)
  const scrollKey = JSON.stringify([project, filters])
  React.useLayoutEffect(() => {
    if (main.current && data && lastList?.key === scrollKey) {
      main.current.scrollTop = lastList.top
      lastList = undefined
    }
  }, [scrollKey, data])
  const savePosition = () => {
    lastList = { key: scrollKey, top: main.current?.scrollTop ?? 0 }
  }
  const focused = () =>
    rows.find(
      (row) => row.name === document.activeElement?.getAttribute("data-message")
    )
  function move(delta: number) {
    const links = Array.from(
      main.current?.querySelectorAll<HTMLAnchorElement>("a[data-message]") ?? []
    )
    const index = links.findIndex((l) => l === document.activeElement)
    links[
      index === -1
        ? delta > 0
          ? 0
          : links.length - 1
        : Math.max(0, Math.min(links.length - 1, index + delta))
    ]?.focus()
  }
  const start = () => setAdding(true)
  useScope("message-board")
  usePageCommand("messageBoard.new", start, !!currentUser)
  useCommand("messageBoard.nextRow", () => move(1))
  useCommand("messageBoard.prevRow", () => move(-1))
  useCommand("messageBoard.nextRowArrow", () => move(1))
  useCommand("messageBoard.prevRowArrow", () => move(-1))
  const [selected, setSelected] = React.useState<string>()
  useCommand(
    "messageBoard.openRow",
    () => {
      if (focused() && document.activeElement instanceof HTMLElement)
        document.activeElement.click()
    },
    { enabled: !!selected }
  )
  useCommand("messageBoard.togglePin", () => {
    const row = focused()
    if (row) void actions.pin(row)
  })
  useCommand("messageBoard.toggleUnread", () => {
    const row = focused()
    if (row) void actions.read(row)
  })
  useCommand("messageBoard.archive", () => {
    const row = focused()
    if (row) void actions.archive(row)
  })
  const create = (
    <Button className="max-md:min-h-11" onClick={start} disabled={!currentUser}>
      {draft ? (
        <>
          <span className="size-2 rounded-full bg-primary-foreground" />
          Resume draft
        </>
      ) : (
        <>
          <PlusIcon />
          <span className="md:hidden">New</span>
          <span className="max-md:hidden">New message</span>
        </>
      )}
    </Button>
  )
  const empty = data && !filtered && !filters.archived && !rows.length
  function section(label: string, list: MessageRow[], pinned = false) {
    if (!list.length) return null
    return (
      <section>
        <h2 className="flex items-center gap-2 border-b py-3 text-compact font-semibold">
          {pinned && <PinIcon className="size-3.5" />}
          {label}
          {pinned && (
            <span className="font-normal text-muted-foreground">
              {list.length} of 5
            </span>
          )}
        </h2>
        <ul className="divide-y">
          {list.map((row) => (
            <li
              key={row.name}
              className="relative flex min-w-0 items-center gap-3 py-4 hover:bg-muted/50 has-[a:focus-visible]:bg-muted has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring max-md:gap-2"
            >
              <span
                className={`size-2 shrink-0 rounded-full ${row.is_unread ? "bg-sidebar-primary" : ""}`}
              />
              <AssigneeAvatar
                person={{
                  ...row.author,
                  full_name: row.author.full_name ?? "",
                }}
                className="size-8 max-md:hidden"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex min-w-0 items-center gap-2">
                  <Link
                    to="/projects/$name/messages/$message"
                    params={{ name: project, message: row.name }}
                    search={filters}
                    data-message={row.name}
                    onFocus={() => setSelected(row.name)}
                    onBlur={() => setSelected(undefined)}
                    onClick={savePosition}
                    className={`truncate text-subtitle outline-none after:absolute after:inset-0 ${row.is_unread ? "font-semibold" : "font-medium"}`}
                  >
                    {row.title}
                  </Link>
                  {(row.is_unread || posted === row.name) && (
                    <Badge className="bg-sidebar-primary/10 text-sidebar-primary">
                      {row.previous_last_read_at && row.unread_comment_count
                        ? row.unread_comment_count + " new"
                        : "New"}
                    </Badge>
                  )}
                  {row.is_archived && <Badge variant="outline">Archived</Badge>}
                </div>
                <p className="truncate text-compact text-muted-foreground">
                  {row.match_excerpt
                    ? "Reply: " + row.match_excerpt
                    : row.summary}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {row.category && (
                    <Badge variant="secondary">{row.category}</Badge>
                  )}
                  {row.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className="max-w-28 truncate">
                      #{tag}
                    </span>
                  ))}
                  {row.tags.length > 2 && (
                    <Popover>
                      <PopoverTrigger
                        className="relative rounded-sm px-1 font-medium hover:underline max-md:-my-3 max-md:min-h-11"
                        aria-label="Show all tags"
                      >
                        +{row.tags.length - 2}
                      </PopoverTrigger>
                      <PopoverContent className="text-sm wrap-anywhere">
                        {row.tags.join(", ")}
                      </PopoverContent>
                    </Popover>
                  )}
                  <span className="truncate">
                    {row.author.full_name || row.author.name} ·{" "}
                    <RelativeTime
                      value={
                        filters.sort === "newest"
                          ? row.creation
                          : row.last_activity_at
                      }
                    />
                  </span>
                </div>
              </div>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MessageSquareIcon className="size-4" />
                {row.comment_count}
                <span className="sr-only"> replies</span>
              </span>
              <MessageMenu row={row} actions={actions} />
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return (
    <>
      <ProjectHeader
        name={project}
        projectName={projectName}
        section="Message Board"
      >
        {!empty && create}
      </ProjectHeader>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto" ref={main}>
        <div className="mx-auto flex min-h-full max-w-5xl flex-col gap-4 px-4 py-4 md:gap-6 md:px-8 md:py-12">
          {!empty && (
            <>
              <div className="flex items-center justify-between max-md:contents">
                <h1 className="text-3xl font-bold tracking-tight max-md:sr-only">
                  Message Board
                </h1>
                {!!counts?.message[project] && (
                  <Button
                    variant="link"
                    className="max-md:order-1 max-md:-my-3 max-md:h-11 max-md:self-end"
                    onClick={() =>
                      void actions.readAll(project).catch(showFailure)
                    }
                  >
                    Mark all read
                  </Button>
                )}
              </div>
              <BoardControls
                filters={filters}
                onChange={onChange}
                options={filtered ? (all?.message ?? rows) : rows}
              />
            </>
          )}
          <div className="order-2 flex flex-1 flex-col gap-4">
            {error ? (
              <div role="alert">
                {frappeErrorMessage(error)}{" "}
                <Button variant="outline" onClick={() => void refetch()}>
                  Try again
                </Button>
              </div>
            ) : !data ? (
              [1, 2, 3].map((n) => <Skeleton key={n} className="h-20" />)
            ) : !rows.length ? (
              <Empty>
                <PageEmptyHeader>
                  <PageEmptyIcon>
                    <MessageSquareTextIcon />
                  </PageEmptyIcon>
                  <PageEmptyTitle>
                    {empty
                      ? "No messages yet"
                      : "No messages match these filters"}
                  </PageEmptyTitle>
                  {empty && (
                    <PageEmptyDescription>
                      Share announcements, decisions and questions with everyone
                      on {projectName}. Replies stay in one thread.
                    </PageEmptyDescription>
                  )}
                </PageEmptyHeader>
                {empty ? (
                  create
                ) : (
                  <Button
                    variant="outline"
                    className="max-md:min-h-11"
                    onClick={() => onChange({})}
                  >
                    Clear filters
                  </Button>
                )}
                {!filters.archived && (
                  <Button
                    variant="link"
                    className="max-md:min-h-11"
                    onClick={() => onChange({ ...filters, archived: true })}
                  >
                    Include archived messages
                  </Button>
                )}
              </Empty>
            ) : (
              <>
                {section("Pinned", pins, true)}
                {section(
                  filters.sort === "newest"
                    ? "Newest posted"
                    : "Latest activity",
                  other
                )}
              </>
            )}
          </div>
        </div>
      </main>
      <MessageDialogs actions={actions} />
      {adding && (
        <MessageComposer
          project={project}
          projectName={projectName}
          draftKey={draftKey}
          onClose={() => setAdding(false)}
          onSaved={(row, count) => {
            setAdding(false)
            setPosted(row.name)
            toast.success(
              count
                ? `Message posted · ${count} ${count === 1 ? "person" : "people"} notified`
                : "Message posted",
              {
                action: {
                  label: "Open",
                  onClick: () =>
                    void navigate({
                      to: "/projects/$name/messages/$message",
                      params: { name: project, message: row.name },
                      search: filters,
                    }),
                },
              }
            )
          }}
        />
      )}
    </>
  )
}
