import * as React from "react"
import { format } from "date-fns"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  RotateCwIcon,
} from "lucide-react"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { groupTodos, useSetTodoDone, useTodos, type Todo } from "@/lib/todos"
import { cn } from "@/lib/utils"

import { TodoDetailPanel, type TodoGuardFn } from "./todo-detail-panel"
import { TodoQuickAdd } from "./todo-quick-add"
import { TodoRow } from "./todo-row"

/** How long a ticked row stays in place with its inline Undo button. */
const UNDO_WINDOW_MS = 4000
const SKELETON_ROWS = [0, 1, 2, 3]

function useIsDesktopSplit() {
  const [desktop, setDesktop] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  )
  React.useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)")
    const onChange = () => setDesktop(mql.matches)
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [])
  return desktop
}

export function TodosPage() {
  const { data: todos, error, isLoading, mutate } = useTodos()
  const setTodoDone = useSetTodoDone()
  const isDesktop = useIsDesktopSplit()

  const [selectedName, setSelectedName] = React.useState<string | null>(null)
  const [showDone, setShowDone] = React.useState(false)
  const [pendingUndoIds, setPendingUndoIds] = React.useState<string[]>([])

  const undoTimersRef = React.useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map())
  const guardRef = React.useRef<TodoGuardFn | null>(null)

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
      void setTodoDone(todo, false)
    },
    [clearUndoTimer, setTodoDone]
  )

  function selectTodo(nextName: string | null) {
    if (nextName === selectedName) return
    if (
      guardRef.current &&
      !guardRef.current(() => setSelectedName(nextName))
    ) {
      return
    }
    setSelectedName(nextName)
  }

  const pendingUndoSet = React.useMemo(
    () => new Set(pendingUndoIds),
    [pendingUndoIds]
  )
  const grouped = React.useMemo(
    () => groupTodos(todos ?? [], pendingUndoSet),
    [todos, pendingUndoSet]
  )
  const selectedTodo = React.useMemo(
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

  const detailPanel = selectedTodo ? (
    <TodoDetailPanel
      key={selectedTodo.name}
      todo={selectedTodo}
      onClose={() => selectTodo(null)}
      onToggleDone={handleToggleDone}
      onDeleted={(deletedName) => {
        clearUndoTimer(deletedName)
        setSelectedName(null)
      }}
      guardRef={guardRef}
    />
  ) : null

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4">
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
        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto px-6 pt-10 pb-16">
          <div className="mx-auto flex w-full max-w-190 flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <h1 className="text-3xl/9 font-semibold tracking-tight">
                  My todos
                </h1>
                <p className="text-sm text-muted-foreground">
                  Private to you.{" "}
                  <span className="font-medium text-foreground">
                    {grouped.counts.open} open
                  </span>{" "}
                  · {grouped.counts.today} today · {grouped.counts.overdue}{" "}
                  overdue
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

            <TodoQuickAdd />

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
                    <Skeleton className="h-4 w-20" />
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
                  onClick={() => void mutate()}
                >
                  <RotateCwIcon />
                  Try again
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-6 pt-1">
                {!hasOpenRows ? (
                  <div className="flex flex-col items-center gap-1.5 py-10 text-center">
                    <p className="text-sm font-medium text-foreground">
                      {grouped.done.length > 0
                        ? "All caught up"
                        : "Nothing on your list yet"}
                    </p>
                    <p className="text-compact text-muted-foreground">
                      {grouped.done.length > 0
                        ? "Add a todo above whenever something comes up."
                        : "Use the box above to jot down personal todos before jumping into projects."}
                    </p>
                  </div>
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
                        selected={selectedTodo?.name === todo.name}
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
                        selected={selectedTodo?.name === todo.name}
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
                        selected={selectedTodo?.name === todo.name}
                        pendingUndo={pendingUndoSet.has(todo.name)}
                        onSelect={() => selectTodo(todo.name)}
                        onToggleDone={() => handleToggleDone(todo)}
                        onUndo={() => handleUndo(todo)}
                      />
                    ))}
                  </TodoSection>
                ) : null}

                <section aria-label="Done" className="border-t pt-4">
                  <button
                    type="button"
                    aria-expanded={showDone}
                    onClick={() => setShowDone((value) => !value)}
                    className="flex items-center gap-2 rounded-md px-1 py-1 text-xs font-semibold text-foreground transition-colors outline-none hover:text-foreground/80 focus-visible:ring-3 focus-visible:ring-ring/30"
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
                  </button>

                  {showDone ? (
                    grouped.done.length > 0 ? (
                      <div className="mt-2 flex flex-col gap-0.5">
                        {grouped.done.map((todo) => (
                          <TodoRow
                            key={todo.name}
                            todo={todo}
                            selected={selectedTodo?.name === todo.name}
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
                    )
                  ) : null}
                </section>
              </div>
            )}
          </div>
        </main>

        {isDesktop && detailPanel ? (
          <aside
            aria-label="Todo details"
            className="flex w-115 shrink-0 flex-col border-l bg-background"
          >
            {detailPanel}
          </aside>
        ) : null}

        {!isDesktop ? (
          <Sheet
            open={selectedTodo !== null}
            onOpenChange={(open) => {
              if (!open) selectTodo(null)
            }}
          >
            <SheetContent
              side="right"
              showCloseButton={false}
              className="w-full sm:max-w-lg"
            >
              {detailPanel}
            </SheetContent>
          </Sheet>
        ) : null}
      </div>
    </>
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
      <div className="flex items-center gap-2 px-3 pb-1 text-xs">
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
