import { Link } from "@tanstack/react-router"
import {
  ChevronsUpDownIcon,
  HomeIcon,
  LogOutIcon,
  SettingsIcon,
  SparklesIcon,
} from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { openWhatsNew } from "@/components/whats-new/store"
import { useWhatsNewBadge } from "@/components/whats-new/use-whats-new-badge"
import { useAccess } from "@/lib/access"
import { FRAPPE_DESK_HREF, useCurrentUser, useLogout } from "@/lib/auth"
import { resetClientState } from "@/lib/client-state"

/** Signed-in Frappe identity. */
export function NavUser() {
  const { isMobile } = useSidebar()
  const { currentUser } = useCurrentUser()
  const logout = useLogout()
  const { access } = useAccess(currentUser)
  const canOpenDesk = access?.canOpenDesk ?? true
  const whatsNew = useWhatsNewBadge()
  const name = access?.fullName ?? currentUser ?? ""
  const subtitle = access?.roleLabel ?? currentUser ?? ""
  const email = currentUser ?? ""
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")

  async function handleLogout() {
    // Clear session-scoped client stores, then sign out so the shared cache
    // becomes Guest and App.tsx re-runs the route guards to redirect to login.
    resetClientState()
    await logout()
  }

  // Paper: "Frappe Identity Footer". A small avatar on the sidebar's accent
  // surface keeps the name in the same lane as the menu labels above it.
  const identity = (
    <>
      <span className="relative flex shrink-0">
        <Avatar size="sm">
          <AvatarFallback className="bg-sidebar-border font-semibold text-sidebar-accent-foreground group-data-[size=sm]/avatar:text-[10px]">
            {initials}
          </AvatarFallback>
        </Avatar>
        {/* Paper (whats new, 01): an update or unseen release. */}
        {whatsNew.updateAvailable || whatsNew.unread ? (
          <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full border-2 border-sidebar bg-sidebar-primary">
            <span className="sr-only">
              {whatsNew.updateAvailable
                ? "Update available"
                : "New release notes"}
            </span>
          </span>
        ) : null}
      </span>
      <div className="grid min-w-0 flex-1 text-start">
        <span className="truncate text-compact font-medium">{name}</span>
        <span className="truncate text-meta text-muted-foreground">
          {subtitle}
        </span>
      </div>
    </>
  )

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="h-12 gap-2 ps-2 group-data-[collapsible=icon]:justify-center aria-expanded:bg-sidebar-accent"
              />
            }
          >
            {identity}
            <ChevronsUpDownIcon className="ms-auto size-4 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-fit"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
                  <Avatar>
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-start text-sm leading-tight">
                    <span className="truncate font-medium">{name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {email}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link to="/settings" />}>
                <SettingsIcon />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openWhatsNew()}>
                <SparklesIcon />
                What’s new
                {whatsNew.updateAvailable ? (
                  <span className="ms-auto rounded-full bg-sidebar-primary px-2 text-meta leading-4 font-medium text-sidebar-primary-foreground">
                    Update
                  </span>
                ) : whatsNew.unread ? (
                  <span className="ms-auto size-2 rounded-full bg-sidebar-primary">
                    <span className="sr-only">New</span>
                  </span>
                ) : null}
              </DropdownMenuItem>
              {canOpenDesk ? (
                <DropdownMenuItem render={<a href={FRAPPE_DESK_HREF} />}>
                  <HomeIcon />
                  Switch to Desk
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout}>
              <LogOutIcon />
              Log out
            </DropdownMenuItem>
            {whatsNew.installedVersion ? (
              <>
                <DropdownMenuSeparator />
                <p className="px-2 pt-1 pb-1.5 text-meta text-muted-foreground">
                  Envision {whatsNew.installedVersion}
                </p>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
