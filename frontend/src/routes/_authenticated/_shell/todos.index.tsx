import { createFileRoute } from "@tanstack/react-router"

// The list itself is rendered by the parent `/todos` layout (`todos.tsx`);
// this index route renders an empty detail slot when no todo is selected.
export const Route = createFileRoute("/_authenticated/_shell/todos/")({
  component: () => null,
})
