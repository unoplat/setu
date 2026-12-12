import * as React from "react"
import { Link, useRouter } from "@tanstack/react-router"
import {
  BellIcon,
  CircleCheckIcon,
  MessageSquareTextIcon,
  SettingsIcon,
  SquareCheckIcon,
} from "lucide-react"

import { openFeedback } from "@/components/feedback/store"
import { NavMain, type NavItem } from "@/components/nav-main"
import { NavProjects } from "@/components/nav-projects"
import { NavSearch } from "@/components/nav-search"
import { NavUser } from "@/components/nav-user"
import { NavTodoLists } from "@/components/todos/nav-todo-lists"
import { UnreadBadge } from "@/components/unread-badge"
import { NavMyTasksViews } from "@/components/views/nav-views"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { useFeedbackStatus } from "@/lib/feedback"
import {
  useInboxCounts,
  useInboxEvents,
  useRevalidateInboxCounts,
} from "@/lib/inbox"
import { EnvisionLogo } from "@/components/envision-logo"
import { useAccess } from "@/lib/access"
import { useCurrentUser } from "@/lib/auth"
import { useMembershipEvents } from "@/lib/members"
import { useProjects } from "@/lib/projects"
import { useOpenTodoCount } from "@/lib/todos"

// Paper: "Projects Sidebar — Empty" (00 — Empty Projects), built on the
// shadcn sidebar-07 block (collapses to icons).
// Global navigation is My tasks, Inbox, Settings; Projects lists the
// Envision-managed projects. My tasks lists its own Views beneath it while it
// is open (Paper: My Tasks 06), as a Project lists its sections and Views.

const NAV: readonly NavItem[] = [
  {
    title: "My tasks",
    to: "/my-tasks",
    icon: <SquareCheckIcon />,
    command: "nav.myTasks",
    sub: <NavMyTasksViews />,
  },
  {
    title: "My todos",
    to: "/todos",
    icon: <CircleCheckIcon />,
    command: "nav.todos",
    sub: <NavTodoLists />,
  },
  { title: "Inbox", to: "/inbox", icon: <BellIcon />, command: "nav.inbox" },
  {
    title: "Settings",
    to: "/settings",
    icon: <SettingsIcon />,
    command: "nav.settings",
  },
]

// Paper: 10c — Inbox. The Inbox item carries the count of records with
// anything unread, in every project; none at zero or while it loads.

// The badge is hidden in the icon-collapsed sidebar, so the bell carries a dot
// there instead, while anything is unread.
const UNREAD_INBOX_ICON = (
  <span className="relative flex shrink-0">
    <BellIcon />
    <span
      aria-hidden="true"
      className="absolute -end-0.5 -top-0.5 hidden size-1.5 rounded-full bg-sidebar-primary group-data-[collapsible=icon]:block"
    />
  </span>
)

/** NAV with the Inbox's unread count and My todos' open count. */
function withBadges(unread: number, openTodos: number): readonly NavItem[] {
  if (unread <= 0 && openTodos <= 0) return NAV
  return NAV.map((item) => {
    if (item.command === "nav.inbox" && unread > 0) {
      return {
        ...item,
        icon: UNREAD_INBOX_ICON,
        badge: <UnreadBadge count={unread} />,
      }
    }
    if (item.command === "nav.todos" && openTodos > 0) {
      return {
        ...item,
        badge: (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            <span aria-hidden="true">{openTodos}</span>
            <span className="sr-only">{openTodos} open</span>
          </span>
        ),
      }
    }
    return item
  })
}

/**
 * On a phone the sidebar is a drawer over the page, and it gets out of the way
 * once the user goes somewhere: a link tapped in it, a palette result, or the
 * browser's back and forward. Returns the click handler for the drawer's
 * parts; the desktop sidebar is left as it is.
 */
function useCloseMobileSidebarOnNavigate() {
  const router = useRouter()
  const { isMobile, openMobile, setOpenMobile } = useSidebar()

  // Listens only while the drawer is open, so opening it never closes it.
  React.useEffect(() => {
    if (!openMobile) return undefined
    return router.subscribe("onBeforeNavigate", (event) => {
      if (event.pathChanged) setOpenMobile(false)
    })
  }, [router, openMobile, setOpenMobile])

  // A tap on the page already open changes no path, so the tap closes it too.
  // React events bubble through portals, so the user menu's links count.
  return (event: React.MouseEvent) => {
    if (
      isMobile &&
      event.target instanceof Element &&
      event.target.closest("a[href]")
    ) {
      setOpenMobile(false)
    }
  }
}

export function EnvisionSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const { currentUser } = useCurrentUser()
  const { access } = useAccess(currentUser)
  const canReadProjects = access?.canReadProjects ?? true
  const canCreateProjects = access?.canCreateProjects ?? false
  const { data: projects, isLoading: projectsLoading } =
    useProjects(canReadProjects)
  const { data: counts } = useInboxCounts()
  const openTodos = useOpenTodoCount()
  const { data: feedbackStatus } = useFeedbackStatus()
  const feedbackAvailable = Boolean(
    feedbackStatus?.message.connected || feedbackStatus?.message.can_manage
  )
  const revalidateCounts = useRevalidateInboxCounts()
  // Mounted on every page, so the badge stays live wherever the user is.
  useInboxEvents(revalidateCounts)
  // Added to or removed from a project: the list and the open project follow.
  useMembershipEvents()
  const { isMobile, setOpenMobile } = useSidebar()
  const closeOnLinkTap = useCloseMobileSidebarOnNavigate()
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader onClick={closeOnLinkTap}>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to="/" />}>
              <EnvisionLogo
                aria-hidden
                className="size-8 rounded-lg ring-1 ring-sidebar-border"
              />
              <span className="flex-1 truncate text-start text-sm font-medium">
                Envision
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <NavSearch />
      </SidebarHeader>
      <SidebarContent onClick={closeOnLinkTap}>
        <NavMain items={withBadges(counts?.message.unread ?? 0, openTodos)} />
        <NavProjects
          projects={projects ?? []}
          loading={projectsLoading}
          canCreate={canCreateProjects}
        />
      </SidebarContent>
      {/* Paper: "Sidebar footer · Feedback + identity". One hairline above
          the pair, inset to the menu's edges, so feedback and identity read
          as one group apart from Projects. */}
      <SidebarFooter
        onClick={closeOnLinkTap}
        className="mx-2 gap-0.5 border-t border-sidebar-border px-0"
      >
        {feedbackAvailable ? (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Submit feedback"
                onClick={(event) => {
                  const trigger = event.currentTarget
                  if (isMobile) setOpenMobile(false)
                  openFeedback(trigger)
                }}
                className="text-muted-foreground hover:text-sidebar-accent-foreground"
              >
                <MessageSquareTextIcon />
                <span className="truncate">Submit feedback</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : null}
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
