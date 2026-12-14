import * as React from "react"
import { ListIcon } from "lucide-react"
import { useMatch, useNavigate } from "@tanstack/react-router"

import {
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { useTodoLists, useTodos } from "@/lib/todos"

import { jumpToTodoList, LOOSE_LIST_KEY } from "./todo-list-jump"

/**
 * Personal todo lists nested beneath "My todos" in the sidebar while My todos
 * is open, matching the Paper design. Clicking any list jumps smoothly to its
 * section on the page (auto-expanding it if folded).
 */
export function NavTodoLists() {
  const { data: lists } = useTodoLists()
  const { data: todos } = useTodos()
  const navigate = useNavigate()
  const { isMobile, setOpenMobile } = useSidebar()
  const detailMatch = useMatch({
    from: "/_authenticated/_shell/todos/$todo",
    shouldThrow: false,
  })

  const looseOpenCount = React.useMemo(() => {
    if (!todos || !lists?.length) return 0
    const listIds = new Set(lists.map((list) => list.name))
    let count = 0
    for (const todo of todos) {
      if (!todo.is_done && (!todo.todo_list || !listIds.has(todo.todo_list))) {
        count += 1
      }
    }
    return count
  }, [todos, lists])

  if (!lists?.length) return null

  function handleJump(listKey: string) {
    if (isMobile) {
      setOpenMobile(false)
      if (detailMatch) {
        void navigate({ to: "/todos" }).then(() => {
          jumpToTodoList(listKey)
        })
        return
      }
    }
    jumpToTodoList(listKey)
  }

  return (
    <SidebarMenuSub className="me-0 pe-0">
      {lists.map((list) => (
        <SidebarMenuSubItem key={list.name}>
          <SidebarMenuSubButton
            render={<button type="button" />}
            onClick={() => handleJump(list.name)}
            className="w-full pe-1"
          >
            <ListIcon className="text-muted-foreground!" />
            <span className="min-w-0 flex-1 truncate">{list.title}</span>
            {list.open_count > 0 ? (
              <span className="ms-auto flex min-w-5 justify-center text-xs text-muted-foreground tabular-nums">
                {list.open_count}
              </span>
            ) : null}
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      ))}
      {looseOpenCount > 0 ? (
        <SidebarMenuSubItem>
          <SidebarMenuSubButton
            render={<button type="button" />}
            onClick={() => handleJump(LOOSE_LIST_KEY)}
            className="w-full pe-1"
          >
            <ListIcon className="text-muted-foreground!" />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              Not in a list
            </span>
            <span className="ms-auto flex min-w-5 justify-center text-xs text-muted-foreground tabular-nums">
              {looseOpenCount}
            </span>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      ) : null}
    </SidebarMenuSub>
  )
}
