import { useLayoutEffect, useRef } from "react"
import { create } from "zustand"
import { useNavigate } from "@tanstack/react-router"

import { openCreateProject } from "@/components/create-project/store"
import { openFeedback } from "@/components/feedback/store"
import { useTheme } from "@/components/theme-provider"
import { openWhatsNew } from "@/components/whats-new/store"

import { useCommand, type CommandId } from "./commands"

type Actions = Partial<Record<CommandId, () => void>>
const usePageActions = create<Actions>(() => ({}))

/** Publish the same page-bound handler to the palette and its shortcut.
 * Keep the callback fresh without re-registering on every keystroke. */
export function usePageCommand(id: CommandId, run: () => void, enabled = true) {
  useCommand(id, run, { enabled })
  const latest = useRef(run)
  useLayoutEffect(() => {
    latest.current = run
  })
  useLayoutEffect(() => {
    if (!enabled) return
    const action = () => latest.current()
    usePageActions.setState({ [id]: action })
    return () => {
      if (usePageActions.getState()[id] === action)
        usePageActions.setState({ [id]: undefined })
    }
  }, [id, enabled])
}

/**
 * Handlers for app-level commands. One place feeds both the hotkey bindings
 * (`GlobalCommands`) and the command palette, so a command behaves the same
 * whether it is typed, clicked, or triggered by its shortcut.
 */
export function useCommandActions(): Partial<Record<CommandId, () => void>> {
  const navigate = useNavigate()
  const { toggleTheme } = useTheme()
  return {
    ...usePageActions(),
    "nav.projects": () => void navigate({ to: "/" }),
    "nav.myTasks": () => void navigate({ to: "/my-tasks" }),
    "nav.todos": () => void navigate({ to: "/todos" }),
    "nav.inbox": () => void navigate({ to: "/inbox" }),
    "nav.settings": () => void navigate({ to: "/settings" }),
    "project.new": openCreateProject,
    "theme.toggle": toggleTheme,
    "feedback.open": () => openFeedback(),
    "whatsNew.open": openWhatsNew,
  }
}
