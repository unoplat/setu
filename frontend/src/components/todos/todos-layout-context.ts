import * as React from "react"

import type { Todo } from "@/lib/todos"

export interface TodosLayoutContextValue {
  toggleDone: (todo: Todo) => void
  clearUndoTimer: (name: string) => void
}

export const TodosLayoutContext =
  React.createContext<TodosLayoutContextValue | null>(null)

export function useTodosLayout(): TodosLayoutContextValue {
  const value = React.useContext(TodosLayoutContext)
  if (!value) {
    throw new Error("useTodosLayout must be used inside TodosPage")
  }
  return value
}
