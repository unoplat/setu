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
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? "true" : undefined}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        "group flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-start transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30 max-md:px-1 max-md:py-3",
        selected
          ? "bg-muted"
          : pendingUndo
            ? "bg-muted/60"
            : "hover:bg-muted/50"
      )}
    >
      <div className="flex w-5 shrink-0 items-center justify-center pt-0.5 max-md:w-6">
        <TodoTick
          size="sm"
          checked={ticked}
          title={todo.title}
          stopPropagation
          onCheckedChange={() => {
            if (pendingUndo) {
              onUndo()
            } else {
              onToggleDone()
            }
          }}
        />
      </div>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm/5 font-medium max-md:line-clamp-2 max-md:text-subtitle/5.5 md:truncate",
            ticked ? "text-muted-foreground line-through" : "text-foreground"
          )}
        >
          {todo.title}
        </p>
        {preview && !todo.is_done && !pendingUndo ? (
          <p className="mt-0.5 truncate text-compact text-muted-foreground">
            {preview}
          </p>
        ) : null}
        {!pendingUndo && dateDisplay.label ? (
          <div className="mt-1.5 flex items-center gap-1.5 text-xs md:hidden">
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
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "flex shrink-0 flex-col items-end justify-center pt-0.5 text-end",
          pendingUndo ? "w-auto md:w-32" : "hidden w-32 md:flex"
        )}
      >
        {pendingUndo ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={(event) => {
              event.stopPropagation()
              onUndo()
            }}
          >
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
    </div>
  )
}
