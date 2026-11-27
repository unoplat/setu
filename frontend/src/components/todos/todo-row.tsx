import * as React from "react"
import { CheckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { firstLineOfHtml, formatTodoRowDate, type Todo } from "@/lib/todos"
import { cn } from "@/lib/utils"

/**
 * One row in My todos: fixed-width tick lane on the left, title and truncated
 * first line of description in the middle, and either a fixed-width date lane
 * or an inline Undo action on the right.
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
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        "group flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-start transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
        selected
          ? "bg-muted"
          : pendingUndo
            ? "bg-muted/60"
            : "hover:bg-muted/50"
      )}
    >
      <div className="flex w-5 shrink-0 items-center justify-center pt-0.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={ticked}
          aria-label={
            ticked ? `Mark “${todo.title}” open` : `Mark “${todo.title}” done`
          }
          onClick={(event) => {
            event.stopPropagation()
            if (pendingUndo) {
              onUndo()
            } else {
              onToggleDone()
            }
          }}
          className={cn(
            "flex size-5 items-center justify-center rounded-full border transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
            ticked
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/40 bg-background text-transparent hover:border-primary"
          )}
        >
          <CheckIcon strokeWidth={2.5} className="size-3" />
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm/5 font-medium",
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
      </div>

      <div className="flex w-32 shrink-0 flex-col items-end justify-center pt-0.5 text-end">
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
