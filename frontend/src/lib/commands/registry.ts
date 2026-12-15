import type { Hotkey } from "@tanstack/react-hotkeys"

/**
 * Command registry.
 *
 * A command is *what* happens ("New project"); a binding is *how* it is
 * triggered (`N`, or the sequence `G` then `P`). The registry only carries the
 * default binding; the effective binding (with user overrides) lives in
 * `bindings.ts`, so users can rebind commands without touching the handlers.
 *
 * Scopes decide when a command may fire (see `scopes.ts`): `global` commands
 * work everywhere except under a modal scope, and modal scopes (dialogs) only
 * expose their own commands.
 */

export type CommandScope =
  | "global"
  | "create-project"
  | "feedback"
  | "project-settings"
  | "create-milestone"
  | "milestone"
  | "milestone-comment"
  | "create-module"
  | "module"
  | "module-comment"
  | "create-link"
  | "link"
  | "link-comment"
  | "project"
  | "message-board"
  | "create-message"
  | "message"
  | "message-comment"
  | "create-task"
  | "task"
  | "task-comment"
  | "todo"
  | "todo-quick-add"
  | "todo-list-form"
  | "subtask-row"
  | "confirm"
  | "shortcut-recorder"

export const SCOPES: Record<CommandScope, { label: string; modal: boolean }> = {
  global: { label: "Everywhere", modal: false },
  "create-project": { label: "Create project dialog", modal: true },
  feedback: { label: "Submit feedback dialog", modal: true },
  "create-milestone": { label: "Create milestone panel", modal: true },
  // Pages, not dialogs. The comment box is its own scope, active only while
  // it has focus, so ⌘↵ there posts the comment instead of saving the
  // description.
  milestone: { label: "Milestone", modal: false },
  "milestone-comment": { label: "Milestone comment box", modal: false },
  "create-module": { label: "Create module panel", modal: true },
  module: { label: "Module", modal: false },
  "module-comment": { label: "Module comment box", modal: false },
  "create-link": { label: "Add link dialog", modal: true },
  link: { label: "Link", modal: false },
  "link-comment": { label: "Link comment box", modal: false },
  project: { label: "Project", modal: false },
  "message-board": { label: "Message Board", modal: false },
  "create-message": { label: "New message panel", modal: true },
  message: { label: "Message", modal: false },
  "message-comment": { label: "Message reply box", modal: false },
  "create-task": { label: "Create task panel", modal: true },
  task: { label: "Task", modal: false },
  "task-comment": { label: "Task comment box", modal: false },
  todo: { label: "Todo", modal: false },
  "todo-quick-add": { label: "Quick-add todo box", modal: false },
  "todo-list-form": { label: "Todo list form", modal: false },
  // The Subtasks table's inline add, while it has focus: ⌘⇧↵ there opens the
  // full panel instead of expanding the description.
  "subtask-row": { label: "Adding a subtask", modal: false },
  // A page, not a dialog: global navigation keeps working on it.
  "project-settings": { label: "Project settings", modal: false },
  // Owns no commands: a Delete confirm is open, and nothing
  // behind it should fire.
  confirm: { label: "Confirm dialog", modal: true },
  // Owns no commands; pushed while recording so nothing else fires.
  "shortcut-recorder": { label: "Recording a shortcut", modal: true },
}

export type Binding =
  | { kind: "hotkey"; hotkey: Hotkey }
  | { kind: "sequence"; keys: Hotkey[] }

export function hotkey(value: Hotkey): Binding {
  return { kind: "hotkey", hotkey: value }
}

export function sequence(...keys: Hotkey[]): Binding {
  return { kind: "sequence", keys }
}

export type CommandGroup =
  | "Navigation"
  | "Projects"
  | "Create project"
  | "Project settings"
  | "Create milestone"
  | "Milestone"
  | "Create module"
  | "Module"
  | "Add link"
  | "Link"
  | "Message Board"
  | "New message"
  | "Message"
  | "Create task"
  | "Task"
  | "Todo"
  | "General"

export const COMMAND_GROUPS: readonly CommandGroup[] = [
  "Navigation",
  "Projects",
  "Create project",
  "Project settings",
  "Create milestone",
  "Milestone",
  "Create module",
  "Module",
  "Add link",
  "Link",
  "Message Board",
  "New message",
  "Message",
  "Create task",
  "Task",
  "Todo",
  "General",
]

interface CommandSpec {
  title: string
  description: string
  group: CommandGroup
  scope: CommandScope
  defaultBinding: Binding | null
  /**
   * Override TanStack Hotkeys' smart default. Left unset, single keys and
   * Shift/Alt chords are ignored while typing in inputs; Mod chords and
   * Escape still fire there.
   */
  ignoreInputs?: boolean
  /** Listed in the ⌘K palette. Commands tied to a dialog stay out of it. */
  inPalette?: boolean
  /** Extra search terms matched in the ⌘K palette without changing visible copy. */
  keywords?: readonly string[]
}

export const COMMANDS = {
  "palette.open": {
    title: "Search",
    description:
      "Search tasks, modules, milestones, links, messages, projects and actions.",
    group: "General",
    scope: "global",
    defaultBinding: hotkey("Mod+K"),
  },
  "theme.toggle": {
    title: "Toggle dark mode",
    description: "Switch between light and dark appearance.",
    group: "General",
    scope: "global",
    defaultBinding: hotkey("D"),
    inPalette: true,
  },
  "feedback.open": {
    title: "Submit feedback",
    description:
      "Share an idea, report a bug, or tell us what could be better.",
    group: "General",
    scope: "global",
    defaultBinding: null,
    inPalette: true,
    keywords: ["report", "bug", "idea", "suggestion", "support"],
  },
  "whatsNew.open": {
    title: "What’s new",
    description:
      "See recent Envision releases and whether an update is available.",
    group: "General",
    scope: "global",
    defaultBinding: null,
    inPalette: true,
    keywords: ["release", "notes", "changelog", "version", "update"],
  },
  "feedback.toggleEditor": {
    title: "Expand or collapse feedback editor",
    description:
      "Switch the feedback field between the compact box and the full editor.",
    group: "General",
    scope: "feedback",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "feedback.collapseEditor": {
    title: "Return to feedback form",
    description: "Leave the full feedback editor, keeping your draft.",
    group: "General",
    scope: "feedback",
    defaultBinding: hotkey("Escape"),
  },
  "feedback.submit": {
    title: "Send feedback",
    description: "Send your feedback from the compact form.",
    group: "General",
    scope: "feedback",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "nav.projects": {
    title: "Go to Projects",
    description: "Open the Projects landing page.",
    group: "Navigation",
    scope: "global",
    defaultBinding: sequence("G", "P"),
    inPalette: true,
  },
  "nav.myTasks": {
    title: "Go to My tasks",
    description: "Open your task list.",
    group: "Navigation",
    scope: "global",
    defaultBinding: sequence("G", "T"),
    inPalette: true,
  },
  "nav.todos": {
    title: "Go to My todos",
    description: "Open your personal todo list.",
    group: "Navigation",
    scope: "global",
    defaultBinding: sequence("G", "D"),
    inPalette: true,
  },
  "nav.inbox": {
    title: "Go to Inbox",
    description: "Open your inbox.",
    group: "Navigation",
    scope: "global",
    defaultBinding: sequence("G", "I"),
    inPalette: true,
  },
  "nav.settings": {
    title: "Go to Settings",
    description: "Open application settings.",
    group: "Navigation",
    scope: "global",
    defaultBinding: sequence("G", "S"),
    inPalette: true,
  },
  "project.new": {
    title: "New project",
    description: "Open the Create Project dialog.",
    group: "Projects",
    scope: "global",
    defaultBinding: hotkey("N"),
    inPalette: true,
  },
  "createProject.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the description between the compact field and the full editor.",
    group: "Create project",
    scope: "create-project",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "createProject.collapseDescription": {
    title: "Return to the form",
    description: "Leave the full description editor, keeping the draft.",
    group: "Create project",
    scope: "create-project",
    defaultBinding: hotkey("Escape"),
  },
  "createProject.submitStep": {
    title: "Create project",
    description: "Submit the Create Project form from any field.",
    group: "Create project",
    scope: "create-project",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "projectSettings.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the project description between the field and the full editor.",
    group: "Project settings",
    scope: "project-settings",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "projectSettings.collapseDescription": {
    title: "Return to settings",
    description: "Leave the full description editor, keeping the edits.",
    group: "Project settings",
    scope: "project-settings",
    defaultBinding: hotkey("Escape"),
  },
  "projectSettings.save": {
    title: "Save changes",
    description: "Save the project's name and description from any field.",
    group: "Project settings",
    scope: "project-settings",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "createMilestone.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the milestone description between the field and the full editor.",
    group: "Create milestone",
    scope: "create-milestone",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "createMilestone.collapseDescription": {
    title: "Return to the form",
    description: "Leave the full description editor, keeping the draft.",
    group: "Create milestone",
    scope: "create-milestone",
    defaultBinding: hotkey("Escape"),
  },
  "createMilestone.submit": {
    title: "Create milestone",
    description: "Submit the Create Milestone form from any field.",
    group: "Create milestone",
    scope: "create-milestone",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "milestone.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the milestone description between the field and the full editor.",
    group: "Milestone",
    scope: "milestone",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "milestone.collapseDescription": {
    title: "Return to the milestone",
    description: "Leave the full description editor, keeping the edits.",
    group: "Milestone",
    scope: "milestone",
    defaultBinding: hotkey("Escape"),
  },
  "milestone.save": {
    title: "Save now",
    description:
      "Save the milestone's description, and any other edit, right away.",
    group: "Milestone",
    scope: "milestone",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "milestone.comment": {
    title: "Post comment",
    description: "Post the comment you are writing on a milestone.",
    group: "Milestone",
    scope: "milestone-comment",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "createModule.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the module description between the field and the full editor.",
    group: "Create module",
    scope: "create-module",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "createModule.collapseDescription": {
    title: "Return to the form",
    description: "Leave the full description editor, keeping the draft.",
    group: "Create module",
    scope: "create-module",
    defaultBinding: hotkey("Escape"),
  },
  "createModule.submit": {
    title: "Create module",
    description: "Submit the Create Module form from any field.",
    group: "Create module",
    scope: "create-module",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "module.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the module description between the field and the full editor.",
    group: "Module",
    scope: "module",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "module.collapseDescription": {
    title: "Return to the module",
    description: "Leave the full description editor, keeping the edits.",
    group: "Module",
    scope: "module",
    defaultBinding: hotkey("Escape"),
  },
  "module.save": {
    title: "Save now",
    description:
      "Save the module's description, and any other edit, right away.",
    group: "Module",
    scope: "module",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "module.comment": {
    title: "Post comment",
    description: "Post the comment you are writing on a module.",
    group: "Module",
    scope: "module-comment",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "nav.messageBoard": {
    title: "Go to Message Board",
    description: "Open this project’s Message Board.",
    group: "Navigation",
    scope: "project",
    defaultBinding: sequence("G", "B"),
    inPalette: true,
  },
  "messageBoard.new": {
    title: "New message",
    description: "Start a message or resume your draft.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("C"),
    inPalette: true,
  },
  "messageBoard.search": {
    title: "Search messages",
    description: "Search this board and its replies.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("/"),
  },
  "messageBoard.nextRow": {
    title: "Next message",
    description: "Move focus through the message list.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("J"),
  },
  "messageBoard.nextRowArrow": {
    title: "Next message (alternate)",
    description: "Move focus through the message list.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("ArrowDown"),
  },
  "messageBoard.prevRow": {
    title: "Previous message",
    description: "Move focus through the message list.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("K"),
  },
  "messageBoard.prevRowArrow": {
    title: "Previous message (alternate)",
    description: "Move focus through the message list.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("ArrowUp"),
  },
  "messageBoard.openRow": {
    title: "Open message",
    description: "Read the focused message and its replies.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("Enter"),
  },
  "messageBoard.toggleUnread": {
    title: "Toggle unread",
    description: "Mark the focused message read or unread.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("U"),
  },
  "messageBoard.togglePin": {
    title: "Toggle pin",
    description: "Pin or unpin the focused message.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("P"),
  },
  "messageBoard.archive": {
    title: "Archive message",
    description: "Archive or restore the focused message.",
    group: "Message Board",
    scope: "message-board",
    defaultBinding: hotkey("Shift+A"),
  },
  "createMessage.submit": {
    title: "Post message",
    description: "Publish the message to this project.",
    group: "New message",
    scope: "create-message",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "createMessage.toggleBody": {
    title: "Expand editor",
    description: "Switch between the panel and full editor.",
    group: "New message",
    scope: "create-message",
    defaultBinding: hotkey("Mod+Shift+Enter"),
    ignoreInputs: false,
  },
  "createMessage.collapseBody": {
    title: "Return to board",
    description: "Collapse the editor or close and keep a draft.",
    group: "New message",
    scope: "create-message",
    defaultBinding: hotkey("Escape"),
  },
  "message.back": {
    title: "Back to Message Board",
    description: "Return to the list or cancel editing.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("Escape"),
  },
  "message.reply": {
    title: "Reply to message",
    description: "Focus the reply box.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("R"),
    inPalette: true,
  },
  "message.edit": {
    title: "Edit message",
    description: "Edit the message and its attachments.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("E"),
    inPalette: true,
  },
  "message.save": {
    title: "Save message",
    description: "Save changes without notifying followers.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "message.toggleBody": {
    title: "Expand message editor",
    description: "Switch to or from the full editor.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("Mod+Shift+Enter"),
    ignoreInputs: false,
  },
  "message.toggleFollow": {
    title: "Follow or unfollow message",
    description: "Toggle Inbox notifications for new replies.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("F"),
    inPalette: true,
  },
  "message.togglePin": {
    title: "Pin or unpin message",
    description: "Toggle pinning at the top of the board.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("P"),
    inPalette: true,
  },
  "message.archive": {
    title: "Archive or restore message",
    description: "Close the discussion or reopen it.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("Shift+A"),
    inPalette: true,
  },
  "message.markUnread": {
    title: "Mark message unread",
    description: "Mark unread and return to the list.",
    group: "Message",
    scope: "message",
    defaultBinding: hotkey("U"),
    inPalette: true,
  },
  "message.createTask": {
    title: "Create task from message",
    description: "Start a task linked to this message.",
    group: "Message",
    scope: "message",
    defaultBinding: null,
    inPalette: true,
  },
  "message.comment": {
    title: "Post reply",
    description: "Post a reply to this message.",
    group: "Message",
    scope: "message-comment",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "createLink.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the link description between the field and the full editor.",
    group: "Add link",
    scope: "create-link",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "createLink.collapseDescription": {
    title: "Return to the form",
    description: "Leave the full description editor, keeping the draft.",
    group: "Add link",
    scope: "create-link",
    defaultBinding: hotkey("Escape"),
  },
  "createLink.submit": {
    title: "Add link",
    description: "Submit the Add link form from any field.",
    group: "Add link",
    scope: "create-link",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "link.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the link description between the field and the full editor.",
    group: "Link",
    scope: "link",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "link.collapseDescription": {
    title: "Return to the link",
    description: "Leave the full description editor, keeping the edits.",
    group: "Link",
    scope: "link",
    defaultBinding: hotkey("Escape"),
  },
  "link.save": {
    title: "Save now",
    description: "Save the link's description, and any other edit, right away.",
    group: "Link",
    scope: "link",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "link.comment": {
    title: "Post comment",
    description: "Post the comment you are writing on a link.",
    group: "Link",
    scope: "link-comment",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "createTask.submit": {
    title: "Create task",
    description: "Submit the Create Task form from any field.",
    group: "Create task",
    scope: "create-task",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "task.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the task description between the field and the full editor.",
    group: "Task",
    scope: "task",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "task.collapseDescription": {
    title: "Return to the task",
    description: "Leave the full description editor, keeping the edits.",
    group: "Task",
    scope: "task",
    defaultBinding: hotkey("Escape"),
  },
  "task.save": {
    title: "Save now",
    description: "Save the task's description, and any other edit, right away.",
    group: "Task",
    scope: "task",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "task.expandSubtask": {
    title: "Open every field",
    description:
      "Open the subtask you are adding in the Create subtask panel, keeping its title.",
    group: "Task",
    scope: "subtask-row",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "task.comment": {
    title: "Post comment",
    description: "Post the comment you are writing on a task.",
    group: "Task",
    scope: "task-comment",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "todo.toggleDescription": {
    title: "Expand or collapse description",
    description:
      "Switch the todo description between the field and the full editor.",
    group: "Todo",
    scope: "todo",
    defaultBinding: hotkey("Mod+Shift+Enter"),
  },
  "todo.collapseDescription": {
    title: "Return to the todo",
    description: "Leave the full description editor, keeping the edits.",
    group: "Todo",
    scope: "todo",
    defaultBinding: hotkey("Escape"),
  },
  "todo.save": {
    title: "Save now",
    description: "Save the todo's description, and any other edit, right away.",
    group: "Todo",
    scope: "todo",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
  "todo.quickAdd": {
    title: "Add todo",
    description: "Add the todo you are writing in the quick-add box.",
    group: "Todo",
    scope: "todo-quick-add",
    defaultBinding: hotkey("Mod+Enter"),
    ignoreInputs: false,
  },
} as const satisfies Record<string, CommandSpec>

export type CommandId = keyof typeof COMMANDS

export interface CommandDefinition extends CommandSpec {
  id: CommandId
}

export const COMMAND_IDS = Object.keys(COMMANDS) as CommandId[]

export function getCommand(id: CommandId): CommandDefinition {
  return { id, ...(COMMANDS[id] as CommandSpec) }
}

export function listCommands(): CommandDefinition[] {
  return COMMAND_IDS.map(getCommand)
}

export function isCommandId(value: string): value is CommandId {
  return Object.hasOwn(COMMANDS, value)
}
