import * as React from "react"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useDeleteTodoList, type Todo, type TodoListGroup } from "@/lib/todos"
import { cn } from "@/lib/utils"

import { TodoListFormDrawer, TodoListInlineForm } from "./todo-list-form"
import { LOOSE_LIST_KEY, todoListDomId } from "./todo-list-jump"
import { TodoQuickAdd } from "./todo-quick-add"
import { TodoRow } from "./todo-row"

/**
 * One Basecamp-style todo list section (or the trailing muted "Not in a list"
 * section when `group.list` is null).
 *
 * Collapsible on both mobile and desktop, with Overdue / Today / Upcoming
 * micro-sections inside, an optional quiet Done sub-section when Show done is
 * active, an inline "+ Add a todo" action pre-bound to this list, and a ⋯ menu
 * for Edit / Delete on named lists.
 */
export function TodoListSection({
  group,
  collapsed,
  onToggleCollapse,
  showDone,
  selectedName,
  isMobile,
  pendingUndoSet,
  onSelectTodo,
  onToggleDone,
  onUndo,
  onMobileAddInList,
  onListDeleted,
}: {
  group: TodoListGroup
  collapsed: boolean
  onToggleCollapse: () => void
  showDone: boolean
  selectedName: string | null
  isMobile: boolean
  pendingUndoSet: ReadonlySet<string>
  onSelectTodo: (name: string) => void
  onToggleDone: (todo: Todo) => void
  onUndo: (todo: Todo) => void
  onMobileAddInList: (listName: string | null) => void
  onListDeleted?: (listName: string) => void
}) {
  const { list } = group
  const listKey = list ? list.name : LOOSE_LIST_KEY
  const deleteTodoList = useDeleteTodoList()

  const [editing, setEditing] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [inlineAddOpen, setInlineAddOpen] = React.useState(false)
  const menuTriggerRef = React.useRef<HTMLButtonElement>(null)

  const hasOpenRows =
    group.overdue.length > 0 ||
    group.today.length > 0 ||
    group.upcoming.length > 0
  const hasVisibleDone = showDone && group.done.length > 0

  const progressPct =
    list && list.total_count > 0
      ? Math.round((list.done_count / list.total_count) * 100)
      : 0

  function handleAddClick() {
    if (isMobile) {
      onMobileAddInList(list ? list.name : null)
    } else {
      if (collapsed) onToggleCollapse()
      setInlineAddOpen(true)
    }
  }

  async function handleDeleteConfirm() {
    if (!list) return
    const result = await deleteTodoList(list.name)
    toast.success(`“${result.title}” deleted`)
    onListDeleted?.(list.name)
  }

  const collapsedSummary = (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
      {group.counts.open > 0 ? (
        <>
          <span>{group.counts.open} open</span>
          {group.counts.overdue > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-destructive">
                {group.counts.overdue} overdue
              </span>
            </>
          ) : null}
          {group.counts.today > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{group.counts.today} today</span>
            </>
          ) : null}
        </>
      ) : list && list.done_count > 0 ? (
        <span>All {list.done_count} done</span>
      ) : (
        <span>Empty</span>
      )}
    </span>
  )

  return (
    <section
      id={todoListDomId(listKey)}
      aria-label={list ? list.title : "Not in a list"}
      className="flex scroll-mt-6 flex-col gap-3"
    >
      {list && editing && !isMobile ? (
        <TodoListInlineForm
          list={list}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-col border-b pb-2.5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={onToggleCollapse}
              className="group/list-toggle flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md py-0.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/30 max-md:min-h-11"
            >
              {collapsed ? (
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover/list-toggle:text-foreground" />
              ) : (
                <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover/list-toggle:text-foreground" />
              )}
              <h2
                className={cn(
                  "truncate text-lg/6 font-semibold tracking-tight max-md:text-base/6",
                  list ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {list ? list.title : "Not in a list"}
              </h2>
              {!list ? (
                <span className="ms-1 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                  {group.counts.open}
                </span>
              ) : null}
            </button>

            <div className="flex shrink-0 items-center gap-2.5">
              {list ? (
                collapsed ? (
                  collapsedSummary
                ) : list.total_count > 0 ? (
                  <div className="flex items-center gap-2.5">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 100 6"
                      preserveAspectRatio="none"
                      className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted md:block"
                    >
                      <rect
                        x="0"
                        y="0"
                        width={progressPct}
                        height="6"
                        rx="3"
                        className="fill-primary transition-all duration-200"
                      />
                    </svg>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {list.done_count}/{list.total_count} done
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">0 todos</span>
                )
              ) : collapsed ? (
                collapsedSummary
              ) : null}

              {list ? (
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
                              size="icon-xs"
                              className="max-md:size-11"
                              aria-label={`Actions for ${list.title}`}
                            />
                          }
                        />
                      }
                    >
                      <EllipsisIcon />
                    </TooltipTrigger>
                    <TooltipContent>List actions</TooltipContent>
                  </Tooltip>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={handleAddClick}>
                      <PlusIcon />
                      Add a todo
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setEditing(true)}>
                      <PencilIcon />
                      Edit list
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDeleting(true)}
                    >
                      <Trash2Icon />
                      Delete list…
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </div>

          {list && !collapsed && list.notes ? (
            <p className="mt-1 ps-5.5 text-compact text-muted-foreground">
              {list.notes}
            </p>
          ) : null}
        </div>
      )}

      {!collapsed ? (
        <div className="flex flex-col gap-4">
          {group.overdue.length > 0 ? (
            <TodoListBucket
              title="Overdue"
              count={group.overdue.length}
              destructive
            >
              {group.overdue.map((todo) => (
                <TodoRow
                  key={todo.name}
                  todo={todo}
                  selected={!isMobile && selectedName === todo.name}
                  pendingUndo={pendingUndoSet.has(todo.name)}
                  onSelect={() => onSelectTodo(todo.name)}
                  onToggleDone={() => onToggleDone(todo)}
                  onUndo={() => onUndo(todo)}
                />
              ))}
            </TodoListBucket>
          ) : null}

          {group.today.length > 0 ? (
            <TodoListBucket title="Today" count={group.today.length}>
              {group.today.map((todo) => (
                <TodoRow
                  key={todo.name}
                  todo={todo}
                  selected={!isMobile && selectedName === todo.name}
                  pendingUndo={pendingUndoSet.has(todo.name)}
                  onSelect={() => onSelectTodo(todo.name)}
                  onToggleDone={() => onToggleDone(todo)}
                  onUndo={() => onUndo(todo)}
                />
              ))}
            </TodoListBucket>
          ) : null}

          {group.upcoming.length > 0 ? (
            <TodoListBucket title="Upcoming" count={group.upcoming.length}>
              {group.upcoming.map((todo) => (
                <TodoRow
                  key={todo.name}
                  todo={todo}
                  selected={!isMobile && selectedName === todo.name}
                  pendingUndo={pendingUndoSet.has(todo.name)}
                  onSelect={() => onSelectTodo(todo.name)}
                  onToggleDone={() => onToggleDone(todo)}
                  onUndo={() => onUndo(todo)}
                />
              ))}
            </TodoListBucket>
          ) : null}

          {!hasOpenRows && !hasVisibleDone ? (
            <p className="px-3 text-compact text-muted-foreground max-md:px-1">
              {list && list.done_count > 0
                ? "All todos in this list are done."
                : "No todos in this list yet."}
            </p>
          ) : null}

          {hasVisibleDone ? (
            <TodoListBucket title="Done" count={group.done.length} muted>
              {group.done.map((todo) => (
                <TodoRow
                  key={todo.name}
                  todo={todo}
                  selected={!isMobile && selectedName === todo.name}
                  pendingUndo={false}
                  onSelect={() => onSelectTodo(todo.name)}
                  onToggleDone={() => onToggleDone(todo)}
                  onUndo={() => onUndo(todo)}
                />
              ))}
            </TodoListBucket>
          ) : null}

          {inlineAddOpen && !isMobile ? (
            <TodoQuickAdd
              fixedList={list ? list.name : null}
              defaultExpanded
              onCancel={() => setInlineAddOpen(false)}
            />
          ) : (
            <button
              type="button"
              onClick={handleAddClick}
              className="inline-flex cursor-pointer items-center gap-2 self-start rounded-lg px-3 py-1.5 text-compact font-medium text-primary transition-colors outline-none hover:bg-primary/8 focus-visible:ring-3 focus-visible:ring-ring/30 max-md:min-h-11 max-md:px-1"
            >
              <PlusIcon className="size-4" />
              <span>Add a todo</span>
            </button>
          )}
        </div>
      ) : null}

      {list ? (
        <>
          <TodoListFormDrawer
            open={editing && isMobile}
            onOpenChange={(next) => {
              if (!next) setEditing(false)
            }}
            list={list}
            onSaved={() => setEditing(false)}
          />

          <ConfirmDialog
            open={deleting}
            onOpenChange={setDeleting}
            finalFocus={menuTriggerRef}
            onConfirm={handleDeleteConfirm}
          >
            <ConfirmHeader
              tone="destructive"
              icon={<Trash2Icon />}
              title={`Delete “${list.title}”?`}
              description={
                list.total_count > 0
                  ? `This permanently deletes “${list.title}” and all ${list.total_count} ${list.total_count === 1 ? "todo" : "todos"} inside it (including their descriptions). This can’t be undone.`
                  : `This permanently deletes the empty list “${list.title}”. This can’t be undone.`
              }
            />
            <ConfirmFooter
              tone="destructive"
              label={
                list.total_count > 0
                  ? `Delete list & ${list.total_count} ${list.total_count === 1 ? "todo" : "todos"}`
                  : "Delete list"
              }
              pendingLabel="Deleting…"
              ready
            />
          </ConfirmDialog>
        </>
      ) : null}
    </section>
  )
}

function TodoListBucket({
  title,
  count,
  destructive = false,
  muted = false,
  children,
}: {
  title: string
  count: number
  destructive?: boolean
  muted?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-2 px-3 pb-1 text-meta tracking-wider uppercase max-md:px-1">
        <h3
          className={cn(
            "font-semibold",
            destructive
              ? "text-destructive"
              : muted
                ? "text-muted-foreground"
                : "text-foreground"
          )}
        >
          {title}
        </h3>
        <span className="font-medium text-muted-foreground tabular-nums">
          {count}
        </span>
      </div>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  )
}
