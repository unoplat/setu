import type { InboxFilter } from "@/lib/inbox"

/**
 * Every TanStack Query key the app uses, in one place.
 *
 * Keys are arrays that go from general to specific (entity, kind, id), so a
 * prefix reaches a whole family: `invalidateQueries({ queryKey:
 * queryKeys.tasks.all })` refreshes every Board and Task page, and
 * `queryKeys.milestones.lists()` every project's milestone list. Every input
 * of a query's request is part of its key.
 * https://tanstack.com/query/latest/docs/framework/react/guides/query-keys
 * https://tkdodo.eu/blog/effective-react-query-keys
 */
export const queryKeys = {
  auth: {
    /** The signed-in Frappe user id, or null for Guest. */
    currentUser: ["auth", "current-user"] as const,
    /** Prefix for all Envision access queries. */
    accessAll: ["auth", "access"] as const,
    /** Layer 1 Envision access state for a signed-in user. */
    access: (user: string) => ["auth", "access", user] as const,
  },

  /** `frappe.client` documents read with `db.getDoc` (a User, a Project). */
  doc: (doctype: string, name: string) => ["doc", doctype, name] as const,

  assignees: {
    all: ["assignees"] as const,
    /** A project's pickable people, or with null the user's colleagues. */
    list: (project: string | null) => ["assignees", project] as const,
  },

  /** Layer 2: who can open each project (setu.api.member). */
  members: {
    all: ["members"] as const,
    list: (project: string) => ["members", "list", project] as const,
    candidates: (project: string, search: string) =>
      ["members", "candidates", project, search] as const,
    removalImpact: (project: string, user: string) =>
      ["members", "removal-impact", project, user] as const,
    administrators: ["members", "administrators"] as const,
  },

  projects: {
    all: ["projects"] as const,
    list: ["projects", "list"] as const,
    /** Blocked Tasks across every Project (Home's greeting). */
    blockedCount: ["projects", "blocked-count"] as const,
    settings: (name: string) => ["projects", "settings", name] as const,
  },

  tasks: {
    all: ["tasks"] as const,
    /** A Project's Board list (bare TaskSummary[]). */
    project: (project: string) => ["tasks", "project", project] as const,
    /** My tasks (bare MyTask[]). */
    mine: ["tasks", "mine"] as const,
    details: () => ["tasks", "detail"] as const,
    detail: (name: string) => ["tasks", "detail", name] as const,
    activity: (name: string) => ["tasks", "activity", name] as const,
    subtaskCount: (name: string) => ["tasks", "subtask-count", name] as const,
  },

  tags: {
    list: ["tags", "list"] as const,
    usage: (tag: string) => ["tags", "usage", tag] as const,
  },

  milestones: {
    all: ["milestones"] as const,
    lists: () => ["milestones", "list"] as const,
    list: (project: string) => ["milestones", "list", project] as const,
    details: () => ["milestones", "detail"] as const,
    detail: (name: string) => ["milestones", "detail", name] as const,
    options: ["milestones", "options"] as const,
    /** The open milestones due soonest, on every Project with []. */
    due: (projects: readonly string[]) =>
      ["milestones", "due", ...projects] as const,
    activity: (name: string) => ["milestones", "activity", name] as const,
    linkedTaskCount: (name: string) =>
      ["milestones", "linked-task-count", name] as const,
  },

  modules: {
    list: (project: string) => ["modules", "list", project] as const,
    detail: (name: string) => ["modules", "detail", name] as const,
    activity: (name: string) => ["modules", "activity", name] as const,
    taskCount: (name: string) => ["modules", "task-count", name] as const,
  },

  messages: {
    all: ["messages"] as const,
    lists: (project: string) => ["messages", "list", project] as const,
    list: (project: string, filters: object) =>
      ["messages", "list", project, filters] as const,
    detail: (name: string) => ["messages", "detail", name] as const,
    activity: (name: string) => ["messages", "activity", name] as const,
    notifiable: (project: string, q: string) =>
      ["messages", "notifiable", project, q] as const,
    unreadCounts: ["messages", "unread-counts"] as const,
  },

  links: {
    list: (project: string) => ["links", "list", project] as const,
    detail: (name: string) => ["links", "detail", name] as const,
    activity: (name: string) => ["links", "activity", name] as const,
    types: ["links", "types"] as const,
  },

  views: {
    /** A Project's views, or with null the user's My tasks views. */
    list: (project: string | null) =>
      project === null
        ? (["views", "mine"] as const)
        : (["views", "project", project] as const),
  },

  todos: {
    all: ["todos"] as const,
    /** Open todos + todos done in the last 7 days (bare Todo[]). */
    list: ["todos", "list"] as const,
    /** Personal todo lists with all-time open/done counts (bare TodoList[]). */
    lists: ["todos", "lists"] as const,
    detail: (name: string) => ["todos", "detail", name] as const,
  },

  inbox: {
    all: ["inbox"] as const,
    lists: () => ["inbox", "list"] as const,
    list: (view: {
      filter: InboxFilter
      unreadOnly: boolean
      project: string | null
    }) => ["inbox", "list", view] as const,
    counts: () => ["inbox", "counts"] as const,
    /** Every project's counts with null (the sidebar badge). */
    count: (project: string | null) => ["inbox", "counts", project] as const,
  },

  push: {
    /** Whether push works on this site, and the user's devices. */
    state: (user: string) => ["push", "state", user] as const,
  },

  search: {
    all: ["search"] as const,
    query: (text: string) => ["search", text] as const,
  },

  feedback: {
    status: ["feedback", "status"] as const,
  },

  /** Installed version, newer releases and their notes (What's new). */
  whatsNew: ["whats-new"] as const,

  github: {
    connection: ["github", "connection"] as const,
    account: (user: string) => ["github", "account", user] as const,
    project: (project: string) => ["github", "project", project] as const,
    tasks: () => ["github", "task"] as const,
    task: (task: string) => ["github", "task", task] as const,
    candidates: (project: string) => ["github", "candidates", project] as const,
    preview: (project: string) => ["github", "preview", project] as const,
    /** Read as one GitHub account (`login`), which the keys must hold. */
    pulls: {
      all: ["github", "pulls"] as const,
      lists: ["github", "pulls", "list"] as const,
      details: ["github", "pulls", "detail"] as const,
      list: (login: string, project: string) =>
        ["github", "pulls", "list", login, project] as const,
      detail: (login: string, project: string, number: number) =>
        ["github", "pulls", "detail", login, project, number] as const,
      diff: (login: string, project: string, number: number) =>
        ["github", "pulls", "diff", login, project, number] as const,
    },
  },
} as const
