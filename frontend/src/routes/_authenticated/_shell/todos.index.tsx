import { createFileRoute } from "@tanstack/react-router"

import { TodosPage } from "@/components/todos/todos-page"

// Personal todos ("My todos"): private checklist for the signed-in user,
// independent of Projects and Tasks (setu/api/todo.py, lib/todos.ts).
export const Route = createFileRoute("/_authenticated/_shell/todos/")({
  component: TodosIndexPage,
})

function TodosIndexPage() {
  return <TodosPage />
}
