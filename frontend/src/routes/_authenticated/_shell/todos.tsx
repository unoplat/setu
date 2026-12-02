import { createFileRoute } from "@tanstack/react-router"

import { TodosPage } from "@/components/todos/todos-page"

// Persistent master-detail layout for My todos: the list stays mounted across
// `/todos` and `/todos/$todo` so selecting a todo updates the URL and resizing
// between desktop and phone never drops unsaved edits.
export const Route = createFileRoute("/_authenticated/_shell/todos")({
  component: TodosPage,
})
