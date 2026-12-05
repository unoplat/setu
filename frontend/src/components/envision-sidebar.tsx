import * as React from "react"
import { Link, useRouter } from "@tanstack/react-router"
import { useFrappeAuth } from "frappe-react-sdk"
import { BellIcon, SettingsIcon, SquareCheckIcon } from "lucide-react"

import { NavMain, type NavItem } from "@/components/nav-main"
import { NavProjects } from "@/components/nav-projects"
import { NavSearch } from "@/components/nav-search"
import { NavUser } from "@/components/nav-user"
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
import {
  useInboxCounts,
  useInboxEvents,
  useRevalidateInboxCounts,
} from "@/lib/inbox"
import { EnvisionLogo } from "@/components/envision-logo"
import { useAccess } from "@/lib/access"
import { useProjects } from "@/lib/projects"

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

/** NAV with the Inbox's unread count; the other items as they are. */
function withUnread(unread: number): readonly NavItem[] {
  if (unread <= 0) return NAV
  return NAV.map((item) =>
    item.command === "nav.inbox"
      ? {
          ...item,
          icon: UNREAD_INBOX_ICON,
          badge: <UnreadBadge count={unread} />,
        }
      : item
  )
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
  const { currentUser } = useFrappeAuth()
  const { access } = useAccess(currentUser)
  const canReadProjects = access?.canReadProjects ?? true
  const canCreateProjects = access?.canCreateProjects ?? true
  const { data: projects } = useProjects(canReadProjects)
  const { data: counts } = useInboxCounts()
  const revalidateCounts = useRevalidateInboxCounts()
  // Mounted on every page, so the badge stays live wherever the user is.
  useInboxEvents(revalidateCounts)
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
        <NavMain items={withUnread(counts?.message.unread ?? 0)} />
        <NavProjects
          projects={projects ?? []}
          canCreate={canCreateProjects}
        />
      </SidebarContent>
      <SidebarFooter onClick={closeOnLinkTap}>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
