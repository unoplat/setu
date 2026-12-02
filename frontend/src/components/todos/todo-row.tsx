import * as React from "react"
import { CalendarIcon } from "lucide-react"

import { TodoTick } from "@/components/app-ui/todo-controls"
import { Button } from "@/components/ui/button"
import { firstLineOfHtml, formatTodoRowDate, type Todo } from "@/lib/todos"
import { cn } from "@/lib/utils"

/**
 * One row in My todos: fixed-width tick lane on the left, title and truncated
 * first line of description in the middle, and either a fixed-width date lane
 * on the right (desktop), an inline calendar line underneath (phones), or an
 * inline Undo action right after ticking.
 */
export function TodoRow({
  todo,
  selected,
  pendingUndo,
  onSelect,
  onToggleDone,
  onUndo,
}: {
  todo: Todo
  selected: boolean
  /** True right after ticking an open todo, while Undo is shown in place. */
  pendingUndo: boolean
  onSelect: () => void
  onToggleDone: () => void
  onUndo: () => void
}) {
  const preview = React.useMemo(
    () => firstLineOfHtml(todo.description),
    [todo.description]
  )
  const dateDisplay = React.useMemo(() => formatTodoRowDate(todo), [todo])
  const ticked = todo.is_done || pendingUndo

  return (
    <li
      className={cn(
        "group relative flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start transition-colors max-md:px-1 max-md:py-3",
        selected
          ? "bg-muted"
          : pendingUndo
            ? "bg-muted/60"
            : "hover:bg-muted/50",
        "has-[>[data-slot=todo-row-trigger]:focus-visible]:ring-3 has-[>[data-slot=todo-row-trigger]:focus-visible]:ring-ring/30"
      )}
    >
      <div className="relative z-10 flex w-5 shrink-0 items-center justify-center pt-0.5 max-md:w-6">
        <TodoTick
          size="sm"
          checked={ticked}
          title={todo.title}
          onCheckedChange={() => {
            if (pendingUndo) {
              onUndo()
            } else {
              onToggleDone()
            }
          }}
        />
      </div>

      <button
        type="button"
        data-slot="todo-row-trigger"
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
        className="min-w-0 flex-1 cursor-pointer text-start outline-none after:absolute after:inset-0 after:rounded-xl"
      >
        <span
          className={cn(
            "block text-sm/5 font-medium max-md:line-clamp-2 max-md:text-subtitle/5.5 md:truncate",
            ticked ? "text-muted-foreground line-through" : "text-foreground"
          )}
        >
          {todo.title}
        </span>
        {preview && !todo.is_done && !pendingUndo ? (
          <span className="mt-0.5 block truncate text-compact text-muted-foreground">
            {preview}
          </span>
        ) : null}
        {!pendingUndo && dateDisplay.label ? (
          <span className="mt-1.5 flex items-center gap-1.5 text-xs md:hidden">
            <CalendarIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0",
                dateDisplay.overdue
                  ? "text-destructive"
                  : "text-muted-foreground"
              )}
            />
            <span
              className={cn(
                "font-medium tabular-nums",
                dateDisplay.overdue
                  ? "text-destructive"
                  : todo.is_done
                    ? "text-muted-foreground"
                    : "text-foreground"
              )}
            >
              {dateDisplay.label}
            </span>
            {dateDisplay.sublabel ? (
              <span className="text-muted-foreground">
                · {dateDisplay.sublabel}
              </span>
            ) : null}
          </span>
        ) : null}
      </button>

      <div
        className={cn(
          "flex shrink-0 flex-col items-end justify-center pt-0.5 text-end",
          pendingUndo
            ? "relative z-10 w-auto md:w-32"
            : "pointer-events-none hidden w-32 md:flex"
        )}
      >
        {pendingUndo ? (
          <Button type="button" variant="outline" size="xs" onClick={onUndo}>
            Undo
          </Button>
        ) : dateDisplay.label ? (
          <>
            <span
              className={cn(
                "text-xs font-medium tabular-nums",
                dateDisplay.overdue
                  ? "text-destructive"
                  : todo.is_done
                    ? "text-muted-foreground"
                    : "text-foreground"
              )}
            >
              {dateDisplay.label}
            </span>
            {dateDisplay.sublabel ? (
              <span className="mt-0.5 text-meta text-muted-foreground">
                {dateDisplay.sublabel}
              </span>
            ) : null}
          </>
        ) : null}
      </div>
    </li>
  )
}
