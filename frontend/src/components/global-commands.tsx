import { useCanCreateProjects } from "@/lib/access"
import { useCommandActions } from "@/lib/command-actions"
import { useCommand } from "@/lib/commands"
import { useFeedbackStatus } from "@/lib/feedback"

/** Registers the app-wide commands' shortcuts. Mounted once in the shell. */
export function GlobalCommands() {
  const actions = useCommandActions()
  const canCreateProjects = useCanCreateProjects()
  const { data: feedbackStatus } = useFeedbackStatus()
  const feedbackAvailable = Boolean(
    feedbackStatus?.message.connected || feedbackStatus?.message.can_manage
  )
  useCommand("nav.projects", actions["nav.projects"] ?? noop)
  useCommand("nav.myTasks", actions["nav.myTasks"] ?? noop)
  useCommand("nav.todos", actions["nav.todos"] ?? noop)
  useCommand("nav.inbox", actions["nav.inbox"] ?? noop)
  useCommand("nav.settings", actions["nav.settings"] ?? noop)
  // Only Envision Administrators create projects (Layer 2).
  useCommand("project.new", actions["project.new"] ?? noop, {
    enabled: canCreateProjects,
  })
  useCommand("theme.toggle", actions["theme.toggle"] ?? noop)
  useCommand("whatsNew.open", actions["whatsNew.open"] ?? noop)
  useCommand("feedback.open", actions["feedback.open"] ?? noop, {
    enabled: feedbackAvailable,
  })
  return null
}

function noop() {}
