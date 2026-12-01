import * as React from "react"
import { useNavigate } from "@tanstack/react-router"
import { format } from "date-fns"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  MenuIcon,
  PlusIcon,
  RotateCwIcon,
} from "lucide-react"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  PageEmptyActions,
  PageEmptyDescription,
  PageEmptyHeader,
  PageEmptyIcon,
  PageEmptyTitle,
} from "@/components/app-ui/page-empty"
import { RecordPlaceholder } from "@/components/record-placeholder"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Empty } from "@/components/ui/empty"
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"
import {
  groupTodos,
  useSetTodoDone,
  useTodo,
  useTodos,
  type Todo,
} from "@/lib/todos"
import { cn } from "@/lib/utils"

import { TodoDetailPanel, type TodoGuardFn } from "./todo-detail-panel"
import { TodoMobileComposer } from "./todo-mobile-composer"
import { TodoQuickAdd } from "./todo-quick-add"
import { TodoRow } from "./todo-row"

/** How long a ticked row stays in place with its inline Undo button. */
const UNDO_WINDOW_MS = 4000
const SKELETON_ROWS = [0, 1, 2, 3]

export function TodosPage({
  routeTodoName,
}: {
  /** Set when rendered by `/todos/$todo` on desktop so that todo opens in the docked panel. */
  routeTodoName?: string
}) {
  const navigate = useNavigate()
  const { toggleSidebar } = useSidebar()
  const isMobile = useIsMobile()
  const { data: todos, error, isLoading, refetch } = useTodos()
  const setTodoDone = useSetTodoDone()

  const [localSelectedName, setLocalSelectedName] = React.useState<
    string | null
  >(null)
  const [showDone, setShowDone] = React.useState(false)
  const [mobileAddOpen, setMobileAddOpen] = React.useState(false)
  const [pendingUndoIds, setPendingUndoIds] = React.useState<string[]>([])

  const quickAddInputRef = React.useRef<HTMLInputElement>(null)
  const undoTimersRef = React.useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map())
  const guardRef = React.useRef<TodoGuardFn | null>(null)

  const selectedName = routeTodoName ?? localSelectedName

  React.useEffect(() => {
    const timers = undoTimersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  const clearUndoTimer = React.useCallback((name: string) => {
    const existing = undoTimersRef.current.get(name)
    if (existing) {
      clearTimeout(existing)
      undoTimersRef.current.delete(name)
    }
    setPendingUndoIds((current) =>
      current.includes(name) ? current.filter((id) => id !== name) : current
    )
  }, [])

  const scheduleUndo = React.useCallback(
    (name: string) => {
      clearUndoTimer(name)
      setPendingUndoIds((current) =>
        current.includes(name) ? current : [...current, name]
      )
      const timer = setTimeout(() => {
        undoTimersRef.current.delete(name)
        setPendingUndoIds((current) => current.filter((id) => id !== name))
      }, UNDO_WINDOW_MS)
      undoTimersRef.current.set(name, timer)
    },
    [clearUndoTimer]
  )

  const handleToggleDone = React.useCallback(
    (todo: Todo) => {
      const nextDone = !todo.is_done
      if (nextDone) {
        scheduleUndo(todo.name)
      } else {
        clearUndoTimer(todo.name)
      }
      void setTodoDone(todo, nextDone).catch(() => {
        clearUndoTimer(todo.name)
      })
    },
    [clearUndoTimer, scheduleUndo, setTodoDone]
  )

  const handleUndo = React.useCallback(
    (todo: Todo) => {
      clearUndoTimer(todo.name)
      // A failure is reported (toast) and rolled back by the hook.
      void setTodoDone(todo, false).catch(() => {})
    },
    [clearUndoTimer, setTodoDone]
  )

  function selectTodo(nextName: string | null) {
    if (isMobile) {
      if (nextName) {
        void navigate({ to: "/todos/$todo", params: { todo: nextName } })
      }
      return
    }
    if (nextName === selectedName) return
    if (routeTodoName) {
      // On `/todos/$todo` desktop, route navigation triggers useAutosaveForm's
      // useBlocker directly if there are unsaved description edits.
      if (nextName) {
        void navigate({
          to: "/todos/$todo",
          params: { todo: nextName },
          replace: true,
        })
      } else {
        void navigate({ to: "/todos", replace: true })
      }
      return
    }
    if (
      guardRef.current &&
      !guardRef.current(() => setLocalSelectedName(nextName))
    ) {
      return
    }
    setLocalSelectedName(nextName)
  }

  const pendingUndoSet = React.useMemo(
    () => new Set(pendingUndoIds),
    [pendingUndoIds]
  )
  const grouped = React.useMemo(
    () => groupTodos(todos ?? [], pendingUndoSet),
    [todos, pendingUndoSet]
  )
  const listSelectedTodo = React.useMemo(
    () =>
      selectedName
        ? (todos?.find((item) => item.name === selectedName) ?? null)
        : null,
    [todos, selectedName]
  )
  const todayHeadingDate = React.useMemo(
    () => format(new Date(), "EEE, MMM d"),
    []
  )

  const hasOpenRows =
    grouped.overdue.length > 0 ||
    grouped.today.length > 0 ||
    grouped.upcoming.length > 0
  const isCompletelyEmpty = !hasOpenRows && grouped.done.length === 0

  return (
    <>
      <header className="flex h-14 shrink-0 items-center border-b bg-background px-1 md:hidden">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-touch"
                aria-label="Open navigation"
                onClick={toggleSidebar}
              />
            }
          >
            <MenuIcon className="size-5" strokeWidth={1.75} />
          </TooltipTrigger>
          <TooltipContent>Open navigation</TooltipContent>
        </Tooltip>
        <div className="flex min-w-0 flex-1 flex-col ps-1">
          <span className="truncate text-xs font-medium text-muted-foreground">
            Private to you
          </span>
          <h1 className="truncate text-lg/5.5 font-semibold tracking-tight text-foreground">
            My todos
          </h1>
        </div>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant={showDone ? "secondary" : "ghost"}
                size="icon-touch"
                aria-label={showDone ? "Hide done" : "Show done"}
                aria-pressed={showDone}
                onClick={() => setShowDone((value) => !value)}
              />
            }
          >
            <CircleCheckIcon className="size-5" strokeWidth={1.75} />
          </TooltipTrigger>
          <TooltipContent>
            {showDone ? "Hide done" : "Show done"}
          </TooltipContent>
        </Tooltip>
      </header>

      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4 max-md:hidden">
        <SidebarTrigger />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbPage>My todos</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto px-6 pt-10 pb-16 max-md:px-4 max-md:pt-0 max-md:pb-24">
          <div className="-mx-4 mb-4 border-b px-4 py-2.5 text-sm text-muted-foreground md:hidden">
            <span className="font-medium text-foreground">
              {grouped.counts.open} open
            </span>{" "}
            · {grouped.counts.today} today ·{" "}
            <span
              className={
                grouped.counts.overdue > 0 ? "text-destructive" : undefined
              }
            >
              {grouped.counts.overdue} overdue
            </span>
          </div>

          <div className="mx-auto flex w-full max-w-190 flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 max-md:hidden">
              <div className="flex flex-col gap-1.5">
                <h1 className="text-3xl/9 font-semibold tracking-tight">
                  My todos
                </h1>
                <p className="text-sm text-muted-foreground">
                  Private to you.{" "}
                  <span className="font-medium text-foreground">
                    {grouped.counts.open} open
                  </span>{" "}
                  · {grouped.counts.today} today ·{" "}
                  <span
                    className={
                      grouped.counts.overdue > 0
                        ? "text-destructive"
                        : undefined
                    }
                  >
                    {grouped.counts.overdue} overdue
                  </span>
                </p>
              </div>
              <Button
                type="button"
                variant={showDone ? "secondary" : "outline"}
                size="sm"
                aria-pressed={showDone}
                onClick={() => setShowDone((value) => !value)}
              >
                <CircleCheckIcon />
                Show done
              </Button>
            </div>

            <TodoQuickAdd inputRef={quickAddInputRef} />

            {isLoading && !todos ? (
              <div className="flex flex-col gap-2 pt-2">
                {SKELETON_ROWS.map((row) => (
                  <div
                    key={row}
                    className="flex items-center gap-3 rounded-xl px-3 py-3"
                  >
                    <Skeleton className="size-5" />
                    <div className="flex flex-1 flex-col gap-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                    <Skeleton className="h-4 w-20 max-md:hidden" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="flex flex-col items-start gap-3 rounded-xl border p-6">
                <p className="text-sm font-medium text-destructive">
                  Couldn’t load your todos
                </p>
                <p className="text-compact text-muted-foreground">
                  {frappeErrorMessage(error)}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                >
                  <RotateCwIcon />
                  Try again
                </Button>
              </div>
            ) : isCompletelyEmpty && !showDone ? (
              <Empty className="my-4">
                <PageEmptyHeader className="max-w-105">
                  <PageEmptyIcon>
                    <CircleCheckIcon />
                  </PageEmptyIcon>
                  <PageEmptyTitle>Nothing on your list yet</PageEmptyTitle>
                  <PageEmptyDescription>
                    Jot down personal todos here before jumping into projects.
                    Only you can see them.
                  </PageEmptyDescription>
                </PageEmptyHeader>
                <PageEmptyActions>
                  <ActionButton
                    size="md"
                    onClick={() => {
                      if (isMobile) {
                        setMobileAddOpen(true)
                      } else {
                        quickAddInputRef.current?.focus()
                      }
                    }}
                  >
                    <PlusIcon data-icon="inline-start" />
                    Add a todo
                  </ActionButton>
                </PageEmptyActions>
              </Empty>
            ) : (
              <div className="flex flex-col gap-6 pt-1">
                {!hasOpenRows ? (
                  <Empty>
                    <PageEmptyHeader className="max-w-105">
                      <PageEmptyIcon>
                        <CircleCheckIcon />
                      </PageEmptyIcon>
                      <PageEmptyTitle>
                        {grouped.done.length > 0
                          ? "All caught up"
                          : "Nothing on your list yet"}
                      </PageEmptyTitle>
                      <PageEmptyDescription>
                        {grouped.done.length > 0
                          ? "Everything open is checked off. Add a todo whenever something comes up."
                          : "Jot down personal todos here before jumping into projects."}
                      </PageEmptyDescription>
                    </PageEmptyHeader>
                  </Empty>
                ) : null}

                {grouped.overdue.length > 0 ? (
                  <TodoSection
                    title="Overdue"
                    count={grouped.overdue.length}
                    destructive
                  >
                    {grouped.overdue.map((todo) => (
                      <TodoRow
                        key={todo.name}
                        todo={todo}
                        selected={!isMobile && selectedName === todo.name}
                        pendingUndo={pendingUndoSet.has(todo.name)}
                        onSelect={() => selectTodo(todo.name)}
                        onToggleDone={() => handleToggleDone(todo)}
                        onUndo={() => handleUndo(todo)}
                      />
                    ))}
                  </TodoSection>
                ) : null}

                {grouped.today.length > 0 ? (
                  <TodoSection
                    title="Today"
                    meta={`· ${todayHeadingDate}`}
                    count={grouped.today.length}
                  >
                    {grouped.today.map((todo) => (
                      <TodoRow
                        key={todo.name}
                        todo={todo}
                        selected={!isMobile && selectedName === todo.name}
                        pendingUndo={pendingUndoSet.has(todo.name)}
                        onSelect={() => selectTodo(todo.name)}
                        onToggleDone={() => handleToggleDone(todo)}
                        onUndo={() => handleUndo(todo)}
                      />
                    ))}
                  </TodoSection>
                ) : null}

                {grouped.upcoming.length > 0 ? (
                  <TodoSection title="Upcoming" count={grouped.upcoming.length}>
                    {grouped.upcoming.map((todo) => (
                      <TodoRow
                        key={todo.name}
                        todo={todo}
                        selected={!isMobile && selectedName === todo.name}
                        pendingUndo={pendingUndoSet.has(todo.name)}
                        onSelect={() => selectTodo(todo.name)}
                        onToggleDone={() => handleToggleDone(todo)}
                        onUndo={() => handleUndo(todo)}
                      />
                    ))}
                  </TodoSection>
                ) : null}

                <Collapsible
                  open={showDone}
                  onOpenChange={setShowDone}
                  render={
                    <section aria-label="Done" className="border-t pt-4" />
                  }
                >
                  <CollapsibleTrigger
                    render={
                      <button
                        type="button"
                        className="flex items-center gap-2 rounded-md px-1 py-1 text-xs font-semibold text-foreground transition-colors outline-none hover:text-foreground/80 focus-visible:ring-3 focus-visible:ring-ring/30"
                      />
                    }
                  >
                    {showDone ? (
                      <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                    )}
                    <span>Done</span>
                    <span className="font-normal text-muted-foreground">
                      {grouped.done.length} this week
                    </span>
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    {grouped.done.length > 0 ? (
                      <div className="mt-2 flex flex-col gap-0.5">
                        {grouped.done.map((todo) => (
                          <TodoRow
                            key={todo.name}
                            todo={todo}
                            selected={!isMobile && selectedName === todo.name}
                            pendingUndo={false}
                            onSelect={() => selectTodo(todo.name)}
                            onToggleDone={() => handleToggleDone(todo)}
                            onUndo={() => handleUndo(todo)}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 px-3 text-compact text-muted-foreground">
                        Nothing completed in the last 7 days.
                      </p>
                    )}
                  </CollapsibleContent>
                </Collapsible>
              </div>
            )}
          </div>
        </main>

        {!isMobile && selectedName ? (
          <aside
            aria-label="Todo details"
            className="flex w-115 shrink-0 flex-col border-l bg-background"
          >
            <DesktopDetailSlot
              name={selectedName}
              listTodo={listSelectedTodo}
              onClose={() => selectTodo(null)}
              onToggleDone={handleToggleDone}
              onDeleted={(deletedName) => {
                clearUndoTimer(deletedName)
                if (routeTodoName) {
                  void navigate({
                    to: "/todos",
                    replace: true,
                    ignoreBlocker: true,
                  })
                } else {
                  setLocalSelectedName(null)
                }
              }}
              guardRef={routeTodoName ? undefined : guardRef}
            />
          </aside>
        ) : null}
      </div>

      <TodoMobileComposer
        open={mobileAddOpen}
        onOpenChange={setMobileAddOpen}
      />
    </>
  )
}

/**
 * Resolves a todo for the desktop split panel: uses the cached list record
 * immediately when present, or loads via `useTodo` for deep-links (e.g. a todo
 * completed more than 7 days ago or before the list query settles).
 */
function DesktopDetailSlot({
  name,
  listTodo,
  onClose,
  onToggleDone,
  onDeleted,
  guardRef,
}: {
  name: string
  listTodo: Todo | null
  onClose: () => void
  onToggleDone: (todo: Todo) => void
  onDeleted: (name: string) => void
  guardRef?: React.MutableRefObject<TodoGuardFn | null>
}) {
  const { data, error, isLoading } = useTodo(listTodo ? null : name)
  const todo = listTodo ?? data?.message ?? null

  if (todo) {
    return (
      <TodoDetailPanel
        key={todo.name}
        mode="panel"
        todo={todo}
        onClose={onClose}
        onToggleDone={onToggleDone}
        onDeleted={onDeleted}
        guardRef={guardRef}
      />
    )
  }

  return (
    <RecordPlaceholder loading={isLoading || (!data && !error)}>
      {error && frappeExceptionType(error) !== "DoesNotExistError"
        ? frappeErrorMessage(error)
        : "This todo doesn’t exist."}
    </RecordPlaceholder>
  )
}

function TodoSection({
  title,
  meta,
  count,
  destructive = false,
  children,
}: {
  title: string
  meta?: string
  count: number
  destructive?: boolean
  children: React.ReactNode
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <div className="flex items-center gap-2 px-3 pb-1 text-xs max-md:px-1">
        <h2
          className={cn(
            "font-semibold",
            destructive ? "text-destructive" : "text-foreground"
          )}
        >
          {title}
        </h2>
        {meta ? <span className="text-muted-foreground">{meta}</span> : null}
        <span className="text-muted-foreground tabular-nums">{count}</span>
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </section>
  )
}
