import {
  defineAppHotkeys,
  type Hotkey,
  type AppHotkeyOptions,
} from "@tanstack/react-hotkeys"

/**
 * Command registry.
 *
 * The catalog defines the shortcuts even for unmounted pages. Components
 * register the entry itself, so TanStack applies user overrides at runtime.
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
  | "pull-requests"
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
  "pull-requests": { label: "Pull requests", modal: false },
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
  | "Pull requests"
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
  "Pull requests",
  "New message",
  "Message",
  "Create task",
  "Task",
  "Todo",
  "General",
]

interface CommandSpec {
  hotkey: Hotkey | null
  scope: CommandScope
  options?: AppHotkeyOptions
  meta: {
    name: string
    description: string
    group: CommandGroup
    /** Listed in the ⌘K palette, with optional extra search terms. */
    inPalette?: boolean
    keywords?: readonly string[]
  }
}

const declarations = {
  "palette.open": {
    hotkey: "Mod+K",
    scope: "global",
    meta: {
      name: "Search",
      description:
        "Search tasks, modules, milestones, links, messages, projects and actions.",
      group: "General",
    },
  },
  "page.search": {
    hotkey: "S",
    scope: "global",
    meta: {
      name: "Search this page",
      description: "Go to the search field of the page you are on.",
      group: "General",
    },
  },
  "page.searchSlash": {
    hotkey: "/",
    scope: "global",
    meta: {
      name: "Search this page (alternate)",
      description: "Go to the search field of the page you are on.",
      group: "General",
    },
  },
  "theme.toggle": {
    hotkey: "D",
    scope: "global",
    meta: {
      name: "Toggle dark mode",
      description: "Switch between light and dark appearance.",
      group: "General",
      inPalette: true,
    },
  },
  "feedback.open": {
    hotkey: null,
    scope: "global",
    meta: {
      name: "Submit feedback",
      description:
        "Share an idea, report a bug, or tell us what could be better.",
      group: "General",
      inPalette: true,
      keywords: ["report", "bug", "idea", "suggestion", "support"],
    },
  },
  "whatsNew.open": {
    hotkey: null,
    scope: "global",
    meta: {
      name: "What’s new",
      description:
        "See recent Envision releases and whether an update is available.",
      group: "General",
      inPalette: true,
      keywords: ["release", "notes", "changelog", "version", "update"],
    },
  },
  "feedback.toggleEditor": {
    hotkey: "Mod+Shift+Enter",
    scope: "feedback",
    meta: {
      name: "Expand or collapse feedback editor",
      description:
        "Switch the feedback field between the compact box and the full editor.",
      group: "General",
    },
  },
  "feedback.collapseEditor": {
    hotkey: "Escape",
    scope: "feedback",
    meta: {
      name: "Return to feedback form",
      description: "Leave the full feedback editor, keeping your draft.",
      group: "General",
    },
  },
  "feedback.submit": {
    hotkey: "Mod+Enter",
    scope: "feedback",
    options: { ignoreInputs: false },
    meta: {
      name: "Send feedback",
      description: "Send your feedback from the compact form.",
      group: "General",
    },
  },
  "nav.projects": {
    hotkey: ["G", "P"],
    scope: "global",
    meta: {
      name: "Go to Projects",
      description: "Open the Projects landing page.",
      group: "Navigation",
      inPalette: true,
    },
  },
  "nav.myTasks": {
    hotkey: ["G", "T"],
    scope: "global",
    meta: {
      name: "Go to My tasks",
      description: "Open your task list.",
      group: "Navigation",
      inPalette: true,
    },
  },
  "nav.todos": {
    hotkey: ["G", "D"],
    scope: "global",
    meta: {
      name: "Go to My todos",
      description: "Open your personal todo list.",
      group: "Navigation",
      inPalette: true,
    },
  },
  "nav.inbox": {
    hotkey: ["G", "I"],
    scope: "global",
    meta: {
      name: "Go to Inbox",
      description: "Open your inbox.",
      group: "Navigation",
      inPalette: true,
    },
  },
  "nav.settings": {
    hotkey: ["G", "S"],
    scope: "global",
    meta: {
      name: "Go to Settings",
      description: "Open application settings.",
      group: "Navigation",
      inPalette: true,
    },
  },
  "project.new": {
    hotkey: "N",
    scope: "global",
    meta: {
      name: "New project",
      description: "Open the Create Project dialog.",
      group: "Projects",
      inPalette: true,
    },
  },
  "createProject.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "create-project",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the description between the compact field and the full editor.",
      group: "Create project",
    },
  },
  "createProject.collapseDescription": {
    hotkey: "Escape",
    scope: "create-project",
    meta: {
      name: "Return to the form",
      description: "Leave the full description editor, keeping the draft.",
      group: "Create project",
    },
  },
  "createProject.submitStep": {
    hotkey: "Mod+Enter",
    scope: "create-project",
    options: { ignoreInputs: false },
    meta: {
      name: "Create project",
      description: "Submit the Create Project form from any field.",
      group: "Create project",
    },
  },
  "projectSettings.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "project-settings",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the project description between the field and the full editor.",
      group: "Project settings",
    },
  },
  "projectSettings.collapseDescription": {
    hotkey: "Escape",
    scope: "project-settings",
    meta: {
      name: "Return to settings",
      description: "Leave the full description editor, keeping the edits.",
      group: "Project settings",
    },
  },
  "projectSettings.save": {
    hotkey: "Mod+Enter",
    scope: "project-settings",
    options: { ignoreInputs: false },
    meta: {
      name: "Save changes",
      description: "Save the project's name and description from any field.",
      group: "Project settings",
    },
  },
  "createMilestone.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "create-milestone",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the milestone description between the field and the full editor.",
      group: "Create milestone",
    },
  },
  "createMilestone.collapseDescription": {
    hotkey: "Escape",
    scope: "create-milestone",
    meta: {
      name: "Return to the form",
      description: "Leave the full description editor, keeping the draft.",
      group: "Create milestone",
    },
  },
  "createMilestone.submit": {
    hotkey: "Mod+Enter",
    scope: "create-milestone",
    options: { ignoreInputs: false },
    meta: {
      name: "Create milestone",
      description: "Submit the Create Milestone form from any field.",
      group: "Create milestone",
    },
  },
  "milestone.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "milestone",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the milestone description between the field and the full editor.",
      group: "Milestone",
    },
  },
  "milestone.collapseDescription": {
    hotkey: "Escape",
    scope: "milestone",
    meta: {
      name: "Return to the milestone",
      description: "Leave the full description editor, keeping the edits.",
      group: "Milestone",
    },
  },
  "milestone.save": {
    hotkey: "Mod+Enter",
    scope: "milestone",
    options: { ignoreInputs: false },
    meta: {
      name: "Save now",
      description:
        "Save the milestone's description, and any other edit, right away.",
      group: "Milestone",
    },
  },
  "milestone.comment": {
    hotkey: "Mod+Enter",
    scope: "milestone-comment",
    options: { ignoreInputs: false },
    meta: {
      name: "Post comment",
      description: "Post the comment you are writing on a milestone.",
      group: "Milestone",
    },
  },
  "createModule.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "create-module",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the module description between the field and the full editor.",
      group: "Create module",
    },
  },
  "createModule.collapseDescription": {
    hotkey: "Escape",
    scope: "create-module",
    meta: {
      name: "Return to the form",
      description: "Leave the full description editor, keeping the draft.",
      group: "Create module",
    },
  },
  "createModule.submit": {
    hotkey: "Mod+Enter",
    scope: "create-module",
    options: { ignoreInputs: false },
    meta: {
      name: "Create module",
      description: "Submit the Create Module form from any field.",
      group: "Create module",
    },
  },
  "module.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "module",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the module description between the field and the full editor.",
      group: "Module",
    },
  },
  "module.collapseDescription": {
    hotkey: "Escape",
    scope: "module",
    meta: {
      name: "Return to the module",
      description: "Leave the full description editor, keeping the edits.",
      group: "Module",
    },
  },
  "module.save": {
    hotkey: "Mod+Enter",
    scope: "module",
    options: { ignoreInputs: false },
    meta: {
      name: "Save now",
      description:
        "Save the module's description, and any other edit, right away.",
      group: "Module",
    },
  },
  "module.comment": {
    hotkey: "Mod+Enter",
    scope: "module-comment",
    options: { ignoreInputs: false },
    meta: {
      name: "Post comment",
      description: "Post the comment you are writing on a module.",
      group: "Module",
    },
  },
  "nav.messageBoard": {
    hotkey: ["G", "B"],
    scope: "project",
    meta: {
      name: "Go to Message Board",
      description: "Open this project’s Message Board.",
      group: "Navigation",
      inPalette: true,
    },
  },
  "nav.pullRequests": {
    hotkey: ["G", "R"],
    scope: "project",
    meta: {
      name: "Go to Pull requests",
      description: "Open this project’s GitHub pull requests.",
      group: "Navigation",
      inPalette: true,
      keywords: ["github", "pr", "review"],
    },
  },
  "messageBoard.new": {
    hotkey: "C",
    scope: "message-board",
    meta: {
      name: "New message",
      description: "Start a message or resume your draft.",
      group: "Message Board",
      inPalette: true,
    },
  },
  "messageBoard.nextRow": {
    hotkey: "J",
    scope: "message-board",
    meta: {
      name: "Next message",
      description: "Move focus through the message list.",
      group: "Message Board",
    },
  },
  "messageBoard.nextRowArrow": {
    hotkey: "ArrowDown",
    scope: "message-board",
    meta: {
      name: "Next message (alternate)",
      description: "Move focus through the message list.",
      group: "Message Board",
    },
  },
  "messageBoard.prevRow": {
    hotkey: "K",
    scope: "message-board",
    meta: {
      name: "Previous message",
      description: "Move focus through the message list.",
      group: "Message Board",
    },
  },
  "messageBoard.prevRowArrow": {
    hotkey: "ArrowUp",
    scope: "message-board",
    meta: {
      name: "Previous message (alternate)",
      description: "Move focus through the message list.",
      group: "Message Board",
    },
  },
  "messageBoard.openRow": {
    hotkey: "Enter",
    scope: "message-board",
    meta: {
      name: "Open message",
      description: "Read the focused message and its replies.",
      group: "Message Board",
    },
  },
  "messageBoard.toggleUnread": {
    hotkey: "U",
    scope: "message-board",
    meta: {
      name: "Toggle unread",
      description: "Mark the focused message read or unread.",
      group: "Message Board",
    },
  },
  "pulls.nextRow": {
    hotkey: "J",
    scope: "pull-requests",
    meta: {
      name: "Next pull request",
      description: "Move to the next pull request in the list.",
      group: "Pull requests",
    },
  },
  "pulls.nextRowArrow": {
    hotkey: "ArrowDown",
    scope: "pull-requests",
    meta: {
      name: "Next pull request (alternate)",
      description: "Move to the next pull request in the list.",
      group: "Pull requests",
    },
  },
  "pulls.prevRow": {
    hotkey: "K",
    scope: "pull-requests",
    meta: {
      name: "Previous pull request",
      description: "Move to the previous pull request in the list.",
      group: "Pull requests",
    },
  },
  "pulls.prevRowArrow": {
    hotkey: "ArrowUp",
    scope: "pull-requests",
    meta: {
      name: "Previous pull request (alternate)",
      description: "Move to the previous pull request in the list.",
      group: "Pull requests",
    },
  },
  "messageBoard.togglePin": {
    hotkey: "P",
    scope: "message-board",
    meta: {
      name: "Toggle pin",
      description: "Pin or unpin the focused message.",
      group: "Message Board",
    },
  },
  "messageBoard.archive": {
    hotkey: "Shift+A",
    scope: "message-board",
    meta: {
      name: "Archive message",
      description: "Archive or restore the focused message.",
      group: "Message Board",
    },
  },
  "createMessage.submit": {
    hotkey: "Mod+Enter",
    scope: "create-message",
    options: { ignoreInputs: false },
    meta: {
      name: "Post message",
      description: "Publish the message to this project.",
      group: "New message",
    },
  },
  "createMessage.toggleBody": {
    hotkey: "Mod+Shift+Enter",
    scope: "create-message",
    options: { ignoreInputs: false },
    meta: {
      name: "Expand editor",
      description: "Switch between the panel and full editor.",
      group: "New message",
    },
  },
  "createMessage.collapseBody": {
    hotkey: "Escape",
    scope: "create-message",
    meta: {
      name: "Return to board",
      description: "Collapse the editor or close and keep a draft.",
      group: "New message",
    },
  },
  "message.back": {
    hotkey: "Escape",
    scope: "message",
    meta: {
      name: "Back to Message Board",
      description: "Return to the list or cancel editing.",
      group: "Message",
    },
  },
  "message.reply": {
    hotkey: "R",
    scope: "message",
    meta: {
      name: "Reply to message",
      description: "Focus the reply box.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.edit": {
    hotkey: "E",
    scope: "message",
    meta: {
      name: "Edit message",
      description: "Edit the message and its attachments.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.save": {
    hotkey: "Mod+Enter",
    scope: "message",
    options: { ignoreInputs: false },
    meta: {
      name: "Save message",
      description: "Save changes without notifying followers.",
      group: "Message",
    },
  },
  "message.toggleBody": {
    hotkey: "Mod+Shift+Enter",
    scope: "message",
    options: { ignoreInputs: false },
    meta: {
      name: "Expand message editor",
      description: "Switch to or from the full editor.",
      group: "Message",
    },
  },
  "message.toggleFollow": {
    hotkey: "F",
    scope: "message",
    meta: {
      name: "Follow or unfollow message",
      description: "Toggle Inbox notifications for new replies.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.togglePin": {
    hotkey: "P",
    scope: "message",
    meta: {
      name: "Pin or unpin message",
      description: "Toggle pinning at the top of the board.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.archive": {
    hotkey: "Shift+A",
    scope: "message",
    meta: {
      name: "Archive or restore message",
      description: "Close the discussion or reopen it.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.markUnread": {
    hotkey: "U",
    scope: "message",
    meta: {
      name: "Mark message unread",
      description: "Mark unread and return to the list.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.createTask": {
    hotkey: null,
    scope: "message",
    meta: {
      name: "Create task from message",
      description: "Start a task linked to this message.",
      group: "Message",
      inPalette: true,
    },
  },
  "message.comment": {
    hotkey: "Mod+Enter",
    scope: "message-comment",
    options: { ignoreInputs: false },
    meta: {
      name: "Post reply",
      description: "Post a reply to this message.",
      group: "Message",
    },
  },
  "createLink.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "create-link",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the link description between the field and the full editor.",
      group: "Add link",
    },
  },
  "createLink.collapseDescription": {
    hotkey: "Escape",
    scope: "create-link",
    meta: {
      name: "Return to the form",
      description: "Leave the full description editor, keeping the draft.",
      group: "Add link",
    },
  },
  "createLink.submit": {
    hotkey: "Mod+Enter",
    scope: "create-link",
    options: { ignoreInputs: false },
    meta: {
      name: "Add link",
      description: "Submit the Add link form from any field.",
      group: "Add link",
    },
  },
  "link.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "link",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the link description between the field and the full editor.",
      group: "Link",
    },
  },
  "link.collapseDescription": {
    hotkey: "Escape",
    scope: "link",
    meta: {
      name: "Return to the link",
      description: "Leave the full description editor, keeping the edits.",
      group: "Link",
    },
  },
  "link.save": {
    hotkey: "Mod+Enter",
    scope: "link",
    options: { ignoreInputs: false },
    meta: {
      name: "Save now",
      description:
        "Save the link's description, and any other edit, right away.",
      group: "Link",
    },
  },
  "link.comment": {
    hotkey: "Mod+Enter",
    scope: "link-comment",
    options: { ignoreInputs: false },
    meta: {
      name: "Post comment",
      description: "Post the comment you are writing on a link.",
      group: "Link",
    },
  },
  "createTask.submit": {
    hotkey: "Mod+Enter",
    scope: "create-task",
    options: { ignoreInputs: false },
    meta: {
      name: "Create task",
      description: "Submit the Create Task form from any field.",
      group: "Create task",
    },
  },
  "task.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "task",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the task description between the field and the full editor.",
      group: "Task",
    },
  },
  "task.collapseDescription": {
    hotkey: "Escape",
    scope: "task",
    meta: {
      name: "Return to the task",
      description: "Leave the full description editor, keeping the edits.",
      group: "Task",
    },
  },
  "task.save": {
    hotkey: "Mod+Enter",
    scope: "task",
    options: { ignoreInputs: false },
    meta: {
      name: "Save now",
      description:
        "Save the task's description, and any other edit, right away.",
      group: "Task",
    },
  },
  "task.expandSubtask": {
    hotkey: "Mod+Shift+Enter",
    scope: "subtask-row",
    meta: {
      name: "Open every field",
      description:
        "Open the subtask you are adding in the Create subtask panel, keeping its title.",
      group: "Task",
    },
  },
  "task.comment": {
    hotkey: "Mod+Enter",
    scope: "task-comment",
    options: { ignoreInputs: false },
    meta: {
      name: "Post comment",
      description: "Post the comment you are writing on a task.",
      group: "Task",
    },
  },
  "todo.toggleDescription": {
    hotkey: "Mod+Shift+Enter",
    scope: "todo",
    meta: {
      name: "Expand or collapse description",
      description:
        "Switch the todo description between the field and the full editor.",
      group: "Todo",
    },
  },
  "todo.collapseDescription": {
    hotkey: "Escape",
    scope: "todo",
    meta: {
      name: "Return to the todo",
      description: "Leave the full description editor, keeping the edits.",
      group: "Todo",
    },
  },
  "todo.save": {
    hotkey: "Mod+Enter",
    scope: "todo",
    options: { ignoreInputs: false },
    meta: {
      name: "Save now",
      description:
        "Save the todo's description, and any other edit, right away.",
      group: "Todo",
    },
  },
  "todo.quickAdd": {
    hotkey: "Mod+Enter",
    scope: "todo-quick-add",
    options: { ignoreInputs: false },
    meta: {
      name: "Add todo",
      description: "Add the todo you are writing in the quick-add box.",
      group: "Todo",
    },
  },
} as const satisfies Record<string, CommandSpec>

export const COMMANDS = defineAppHotkeys(declarations)

declare module "@tanstack/react-hotkeys" {
  interface Register {
    appHotkeys: typeof COMMANDS
  }
}

export type CommandId = keyof typeof COMMANDS
export type CommandDefinition = CommandSpec["meta"] & {
  id: CommandId
  scope: CommandScope
}

export const COMMAND_IDS = Object.keys(COMMANDS) as CommandId[]

export function getCommand(id: CommandId): CommandDefinition {
  const { scope, meta } = declarations[id]
  return { id, scope, ...meta }
}

export function listCommands(): CommandDefinition[] {
  return COMMAND_IDS.map(getCommand)
}

export function isCommandId(value: string): value is CommandId {
  return Object.hasOwn(COMMANDS, value)
}
