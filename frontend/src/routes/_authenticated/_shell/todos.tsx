import { createFileRoute, Outlet } from "@tanstack/react-router"

// Layout for My todos: the list is its index route (`todos.index.tsx`) and a
// single todo is its child route (`todos.$todo.tsx`), matching `my-tasks.tsx`.
export const Route = createFileRoute("/_authenticated/_shell/todos")({
  component: Outlet,
})
