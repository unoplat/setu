import * as React from "react"
import { useSelector, useStore } from "@tanstack/react-form"
import { Link } from "@tanstack/react-router"
import { useSWRConfig } from "frappe-react-sdk"
import {
  ArrowRightIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  LockIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { TodoDatesRowButton, TodoTick } from "@/components/app-ui/todo-controls"
import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import { visibleError } from "@/components/milestones/form"
import {
  DescriptionField,
  SaveIndicator,
  UnsavedEditsDialog,
} from "@/components/record-detail"
import { RelativeTime } from "@/components/relative-time"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FieldError } from "@/components/ui/field"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAutosaveForm, type ConflictChoice } from "@/lib/autosave"
import { useCommand, useScope } from "@/lib/commands"
import { frappeExceptionType } from "@/lib/frappe-error"
import { formatShortDay } from "@/lib/milestones"
import {
  TODOS_KEY,
  formatTodoDetailHint,
  formatWeekdayDay,
  todoKey,
  useDeleteTodo,
  useTodo,
  useUpdateTodo,
  type Todo,
} from "@/lib/todos"
import { cn } from "@/lib/utils"

import { TodoDateRangePicker } from "./todo-date-picker"

interface TodoFormValues {
  title: string
  description: string
  start_date: string
  end_date: string
}

function todoValues(todo: Todo): TodoFormValues {
  return {
    title: todo.title,
    description: todo.description,
    start_date: todo.start_date ?? "",
    end_date: todo.end_date ?? "",
  }
}

function prepareTodo(values: TodoFormValues): TodoFormValues {
  return {
    ...values,
    title: values.title.trim(),
  }
}

function formatMobileDatesRow(startDate: string, endDate: string): string {
  if (!endDate) return "Add dates"
  if (startDate && startDate !== endDate) {
    return `${formatWeekdayDay(startDate)} → ${formatWeekdayDay(endDate)}`
  }
  return formatWeekdayDay(endDate)
}

export type TodoGuardFn = (proceed: () => void) => boolean

/**
 * Shared detail view for a single personal todo: rendered in the docked
 * right-hand panel on desktop (`mode="panel"`) and as a full page on phones
 * (`mode="page"`).
 *
 * Title and dates autosave on their own; description uses `DescriptionField`
 * with manual Save / Discard, full-screen Expand, `modified` conflict
 * detection, and the unsaved-edits leave guard — matching the Task detail page.
 */
export function TodoDetailPanel({
  todo: listTodo,
  mode = "panel",
  onClose,
  onToggleDone,
  onDeleted,
  guardRef,
}: {
  todo: Todo
  /** "panel" for desktop split view; "page" for the full-page phone route. */
  mode?: "panel" | "page"
  onClose?: () => void
  onToggleDone: (todo: Todo) => void
  onDeleted: (name: string) => void
  /** Registered on desktop `/todos` so switching rows or closing checks unsaved edits. */
  guardRef?: React.MutableRefObject<TodoGuardFn | null>
}) {
  const isPage = mode === "page"

  // Fetch single record too so focus revalidation catches edits from other tabs.
  const { data: fresh } = useTodo(listTodo.name)
  const todo = fresh?.message ?? listTodo

  const { mutate: revalidate } = useSWRConfig()
  const updateTodo = useUpdateTodo()
  const deleteTodo = useDeleteTodo()

  const [expanded, setExpanded] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [localProceed, setLocalProceed] = React.useState<(() => void) | null>(
    null
  )
  const menuTriggerRef = React.useRef<HTMLButtonElement>(null)

  // Latest server `modified` for conflict checks, plus a one-shot flag when
  // the user picks "Keep mine" to overwrite a conflict.
  const latestModifiedRef = React.useRef(todo.modified)
  const forceOverwriteRef = React.useRef(false)
  React.useEffect(() => {
    latestModifiedRef.current = todo.modified
  }, [todo.modified])

  const saved = React.useMemo(() => todoValues(todo), [todo])
  const autosave = useAutosaveForm<TodoFormValues>({
    saved,
    manual: ["description"],
    prepare: prepareTodo,
    save: async (changes) => {
      const sendingDescription = changes.description !== undefined
      const checkModified = sendingDescription && !forceOverwriteRef.current
      try {
        const next = await updateTodo({
          name: todo.name,
          ...changes,
          ...(checkModified ? { modified: latestModifiedRef.current } : {}),
        })
        latestModifiedRef.current = next.modified
        return todoValues(next)
      } catch (error) {
        if (frappeExceptionType(error) === "TimestampMismatchError") {
          void revalidate(todoKey(todo.name))
          void revalidate(TODOS_KEY)
        }
        throw error
      } finally {
        forceOverwriteRef.current = false
      }
    },
  })
  const { form, flush, saveAll, status, manualPending, resolveConflicts } =
    autosave

  const resolveWithOverwrite = React.useCallback(
    (choice: ConflictChoice, fields?: (keyof TodoFormValues)[]) => {
      if (choice === "mine") {
        forceOverwriteRef.current = true
      }
      resolveConflicts(choice, fields)
    },
    [resolveConflicts]
  )

  useScope("todo")
  useCommand("todo.toggleDescription", () => setExpanded((value) => !value))
  useCommand("todo.collapseDescription", () => setExpanded(false), {
    enabled: expanded,
  })
  useCommand("todo.save", () => void saveAll())

  // Guard closing the panel or switching to another todo on the same route
  // while description edits are unsaved or an autosave has failed/conflicted.
  React.useEffect(() => {
    if (!guardRef) return
    guardRef.current = (proceed: () => void) => {
      const needsPrompt =
        manualPending ||
        status === "error" ||
        status === "conflict" ||
        status === "invalid"
      if (needsPrompt) {
        setLocalProceed(() => proceed)
        return false
      }
      void flush()
      return true
    }
    return () => {
      guardRef.current = null
    }
  }, [guardRef, manualPending, status, flush])

  const liveTitle = useSelector(form.store, (state) => state.values.title)
  const startDate = useStore(form.store, (state) => state.values.start_date)
  const endDate = useStore(form.store, (state) => state.values.end_date)

  const dateHint = React.useMemo(
    () => formatTodoDetailHint(startDate, endDate, todo.is_done),
    [startDate, endDate, todo.is_done]
  )

  function handleDatesChange(next: { start_date: string; end_date: string }) {
    form.setFieldValue("start_date", next.start_date)
    form.setFieldValue("end_date", next.end_date)
    void flush()
  }

  async function handleDeleteConfirm() {
    const result = await deleteTodo(todo.name)
    toast.success(`“${result.title}” deleted`)
    onDeleted(todo.name)
  }

  const leaving =
    autosave.leaving ??
    (localProceed
      ? {
          stay: () => setLocalProceed(null),
          discard: () => {
            const proceed = localProceed
            setLocalProceed(null)
            proceed()
          },
          retry: async () => {
            await saveAll()
            const proceed = localProceed
            if (!autosave.manualPending && autosave.status !== "error") {
              setLocalProceed(null)
              proceed()
            }
          },
        }
      : null)

  const actionsMenu = (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  ref={menuTriggerRef}
                  type="button"
                  variant="ghost"
                  size={isPage ? "icon-touch" : "icon-sm"}
                  aria-label="Todo actions"
                />
              }
            />
          }
        >
          <EllipsisIcon />
        </TooltipTrigger>
        <TooltipContent>Todo actions</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          variant="destructive"
          onClick={() => setDeleting(true)}
        >
          <Trash2Icon />
          Delete todo…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const metadataText = (
    <span className="truncate">
      Created {formatShortDay(todo.creation)} · Edited{" "}
      <RelativeTime value={todo.modified} />
    </span>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header
        className={cn(
          "flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background",
          isPage ? "sticky top-0 z-30 px-1" : "px-5"
        )}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {isPage ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-touch"
                    nativeButton={false}
                    aria-label="Back to My todos"
                    render={<Link to="/todos" />}
                  />
                }
              >
                <ChevronLeftIcon className="size-6" strokeWidth={1.75} />
              </TooltipTrigger>
              <TooltipContent>Back to My todos</TooltipContent>
            </Tooltip>
          ) : null}
          <LockIcon className="size-3.5 shrink-0" />
          <span className="shrink-0">Private todo</span>
          {status !== "idle" && status !== "saved" ? (
            <>
              <span aria-hidden="true">·</span>
              <SaveIndicator
                status={status}
                error={autosave.error}
                savedAt={autosave.savedAt}
                onRetry={() => void flush()}
                onResolve={(choice) => resolveWithOverwrite(choice)}
              />
            </>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actionsMenu}
          {!isPage && onClose ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Close todo panel"
                    onClick={onClose}
                  />
                }
              >
                <XIcon />
              </TooltipTrigger>
              <TooltipContent>Close panel</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </header>

      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto",
          isPage ? "px-5 py-5 pb-safe-bottom" : "px-6 py-6"
        )}
      >
        <form
          noValidate
          aria-label="Todo"
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            const { submitter } = event.nativeEvent as SubmitEvent
            if (submitter?.closest(".envision-rte")) return
            void flush()
          }}
        >
          <div className="flex items-start gap-3">
            <div className="pt-1">
              <TodoTick
                size="lg"
                checked={todo.is_done}
                title={todo.title}
                onCheckedChange={() => onToggleDone(todo)}
              />
            </div>

            <form.Field
              name="title"
              listeners={autosave.listeners.typed}
              validators={{
                onChange: ({ value }): string | undefined =>
                  value.trim() ? undefined : "Give the todo a title.",
              }}
            >
              {(field) => {
                const error = visibleError(field.state.meta)
                return (
                  <div className="-mx-2 flex min-w-0 flex-1 flex-col gap-1">
                    <textarea
                      id="todo-title"
                      name="title"
                      rows={1}
                      aria-label="Todo title"
                      placeholder="Todo title"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(
                          event.target.value.replace(/\r?\n/g, " ")
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          event.currentTarget.blur()
                          void flush()
                        }
                      }}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                      className={cn(
                        "-my-1 field-sizing-content w-full resize-none rounded-md bg-transparent px-2 py-1 text-xl/7 font-semibold tracking-tight transition-colors outline-none hover:bg-foreground/6 focus-visible:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:ring-3 aria-invalid:ring-destructive/20",
                        isPage && "text-2xl/8",
                        todo.is_done && "text-muted-foreground line-through"
                      )}
                    />
                    <FieldError>{error}</FieldError>
                  </div>
                )
              }}
            </form.Field>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Dates
              </span>
              {isPage && dateHint ? (
                <span
                  className={cn(
                    "text-xs font-medium",
                    dateHint.tone === "destructive"
                      ? "text-destructive"
                      : dateHint.tone === "primary"
                        ? "text-sidebar-primary"
                        : "text-muted-foreground"
                  )}
                >
                  {dateHint.text}
                </span>
              ) : null}
            </div>

            {isPage ? (
              <TodoDateRangePicker
                startDate={startDate}
                endDate={endDate}
                initialSlot="start"
                onChange={handleDatesChange}
                trigger={
                  <TodoDatesRowButton>
                    <span className="flex min-w-0 items-center gap-2.5 truncate">
                      <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span
                        className={cn(
                          "truncate font-medium",
                          endDate ? "text-foreground" : "text-muted-foreground"
                        )}
                      >
                        {formatMobileDatesRow(startDate, endDate)}
                      </span>
                    </span>
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                  </TodoDatesRowButton>
                }
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <TodoDateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  initialSlot="start"
                  onChange={handleDatesChange}
                  trigger={
                    <Button type="button" variant="outline" size="sm">
                      <CalendarIcon className="text-muted-foreground" />
                      <span
                        className={
                          startDate ? undefined : "text-muted-foreground"
                        }
                      >
                        {startDate ? formatWeekdayDay(startDate) : "Start"}
                      </span>
                    </Button>
                  }
                />
                <ArrowRightIcon
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                <TodoDateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  initialSlot="end"
                  onChange={handleDatesChange}
                  trigger={
                    <Button type="button" variant="outline" size="sm">
                      <CalendarIcon className="text-muted-foreground" />
                      <span
                        className={
                          endDate ? undefined : "text-muted-foreground"
                        }
                      >
                        {endDate ? formatWeekdayDay(endDate) : "End"}
                      </span>
                    </Button>
                  }
                />
                {dateHint ? (
                  <span
                    className={cn(
                      "ms-1 text-xs font-medium",
                      dateHint.tone === "destructive"
                        ? "text-destructive"
                        : dateHint.tone === "primary"
                          ? "text-sidebar-primary"
                          : "text-muted-foreground"
                    )}
                  >
                    {dateHint.text}
                  </span>
                ) : null}
              </div>
            )}
          </div>

          <form.Field name="description">
            {(field) => (
              <DescriptionField
                value={field.state.value}
                revision={autosave.replaced.description ?? 0}
                conflict={
                  autosave.conflicts.includes("description")
                    ? (choice) => resolveWithOverwrite(choice, ["description"])
                    : null
                }
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                expanded={expanded}
                onExpand={() => setExpanded(true)}
                onCollapse={() => setExpanded(false)}
                label="Todo description"
                subtitle={`${liveTitle.trim() || todo.title} · Private todo`}
                toggleCommand="todo.toggleDescription"
                collapseCommand="todo.collapseDescription"
                saveCommand="todo.save"
                save={{
                  dirty: autosave.manualPending,
                  error: autosave.manualPending ? autosave.failure : null,
                  onSave: saveAll,
                  onDiscard: autosave.discard,
                }}
                privateImagesOnly
              />
            )}
          </form.Field>

          {isPage ? (
            <div className="border-t pt-4 text-xs text-muted-foreground">
              {metadataText}
            </div>
          ) : null}
        </form>
      </div>

      {!isPage ? (
        <footer className="flex shrink-0 items-center justify-between gap-4 border-t px-6 py-3.5 text-xs text-muted-foreground">
          {metadataText}
          <Button
            type="button"
            variant="destructive"
            size="xs"
            onClick={() => setDeleting(true)}
          >
            <Trash2Icon />
            Delete
          </Button>
        </footer>
      ) : null}

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        finalFocus={menuTriggerRef}
        onConfirm={handleDeleteConfirm}
      >
        <ConfirmHeader
          tone="destructive"
          icon={<Trash2Icon />}
          title={`Delete “${todo.title}”?`}
          description="This personal todo and its description are permanently deleted. This can’t be undone."
        />
        <ConfirmFooter
          tone="destructive"
          label="Delete todo"
          pendingLabel="Deleting…"
          ready
        />
      </ConfirmDialog>

      <UnsavedEditsDialog
        leaving={leaving}
        record={todo.title}
        reason={autosave.error}
        saving={status === "saving"}
        conflict={status === "conflict"}
        description={manualPending}
      />
    </div>
  )
}
