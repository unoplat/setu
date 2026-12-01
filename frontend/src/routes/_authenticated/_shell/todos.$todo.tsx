import * as React from "react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ChevronLeftIcon, LockIcon } from "lucide-react"

import { RecordPlaceholder } from "@/components/record-placeholder"
import { TodoDetailPanel } from "@/components/todos/todo-detail-panel"
import { TodosPage } from "@/components/todos/todos-page"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { frappeErrorMessage, frappeExceptionType } from "@/lib/frappe-error"
import { useSetTodoDone, useTodo, useTodos, type Todo } from "@/lib/todos"

// Single todo route: full page on phones (matching Task detail), and the split
// list + docked detail panel on desktop deep-links.
export const Route = createFileRoute("/_authenticated/_shell/todos/$todo")({
  component: TodoRoutePage,
})

function TodoRoutePage() {
  const { todo: todoName } = Route.useParams()
  const isMobile = useIsMobile()

  if (!isMobile) {
    return <TodosPage routeTodoName={todoName} />
  }

  return <TodoMobilePage todoName={todoName} />
}

function TodoMobilePage({ todoName }: { todoName: string }) {
  const navigate = useNavigate()
  const { data: list } = useTodos()
  const { data, error, isLoading } = useTodo(todoName)
  const setTodoDone = useSetTodoDone()

  const cachedTodo = React.useMemo(
    () => list?.find((item) => item.name === todoName) ?? null,
    [list, todoName]
  )
  const todo = data?.message ?? cachedTodo

  const handleToggleDone = React.useCallback(
    (item: Todo) => {
      // A failure is reported (toast) and rolled back by the hook.
      void setTodoDone(item, !item.is_done).catch(() => {})
    },
    [setTodoDone]
  )

  if (todo) {
    return (
      <TodoDetailPanel
        key={todo.name}
        mode="page"
        todo={todo}
        onToggleDone={handleToggleDone}
        onDeleted={() =>
          void navigate({ to: "/todos", replace: true, ignoreBlocker: true })
        }
      />
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-1">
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
        <LockIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Private todo</span>
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <RecordPlaceholder loading={isLoading || (!data && !error)}>
          {error && frappeExceptionType(error) !== "DoesNotExistError"
            ? frappeErrorMessage(error)
            : "This todo doesn’t exist."}
        </RecordPlaceholder>
      </main>
    </div>
  )
}
