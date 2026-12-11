import * as React from "react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ChevronLeftIcon, LockIcon, XIcon } from "lucide-react"

import { RecordPlaceholder } from "@/components/record-placeholder"
import { TodoDetailPanel } from "@/components/todos/todo-detail-panel"
import { useTodosLayout } from "@/components/todos/todos-layout-context"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"
import { useTodo, useTodos } from "@/lib/todos"
import { cn } from "@/lib/utils"

// Single todo child route inside the persistent `/todos` layout: docked panel
// beside the list on desktop, full page on phones. Keeping one mounted
// `TodoDetailPanel` across breakpoints preserves unsaved edits on resize.
export const Route = createFileRoute("/_authenticated/_shell/todos/$todo")({
  component: TodoRoutePage,
})

function TodoRoutePage() {
  const { todo: todoName } = Route.useParams()
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const { toggleDone, clearUndoTimer } = useTodosLayout()
  const { data: list } = useTodos()

  const cachedTodo = React.useMemo(
    () => list?.find((item) => item.name === todoName) ?? null,
    [list, todoName]
  )
  const { data, error, isLoading } = useTodo(cachedTodo ? null : todoName)
  const todo = cachedTodo ?? data?.message ?? null

  return (
    <aside
      aria-label="Todo details"
      className="flex min-h-0 w-115 shrink-0 flex-col border-l bg-background max-md:w-full max-md:flex-1 max-md:border-l-0"
    >
      {todo ? (
        <TodoDetailPanel
          key={todo.name}
          mode={isMobile ? "page" : "panel"}
          todo={todo}
          onClose={() => void navigate({ to: "/todos" })}
          onToggleDone={toggleDone}
          onDeleted={(deletedName) => {
            clearUndoTimer(deletedName)
            void navigate({ to: "/todos", replace: true, ignoreBlocker: true })
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
          <header
            className={cn(
              "flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background",
              isMobile ? "sticky top-0 z-30 px-1" : "px-5"
            )}
          >
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              {isMobile ? (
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
              <span>Private todo</span>
            </div>
            {!isMobile ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Close todo panel"
                      onClick={() => void navigate({ to: "/todos" })}
                    />
                  }
                >
                  <XIcon />
                </TooltipTrigger>
                <TooltipContent>Close panel</TooltipContent>
              </Tooltip>
            ) : null}
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <RecordPlaceholder loading={isLoading || (!data && !error)}>
              {error && frappeExceptionType(error) !== "DoesNotExistError"
                ? frappeErrorMessage(error)
                : "This todo doesn’t exist."}
            </RecordPlaceholder>
          </div>
        </div>
      )}
    </aside>
  )
}
