import { Link } from "@tanstack/react-router"
import {
  ChevronsUpDownIcon,
  HomeIcon,
  LogOutIcon,
  SettingsIcon,
} from "lucide-react"

import { resetClientState } from "@/lib/client-state"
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
import { FRAPPE_DESK_HREF, useCurrentUser, useLogout } from "@/lib/auth"
import { useFrappeDoc } from "@/lib/frappe-query"

/** Signed-in Frappe identity. */
export function NavUser() {
  const { isMobile } = useSidebar()
  const { currentUser } = useCurrentUser()
  const logout = useLogout()
  // Skipped until the session user is known; otherwise it would request
  // /api/resource/User/ with an empty name on first render.
  const { data: user } = useFrappeDoc<{
    full_name?: string
    user_type?: string
  }>("User", currentUser)
  const canOpenDesk = user?.user_type !== "Website User"
  const name = user?.full_name ?? currentUser ?? ""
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

  const identity = (
    <>
      <Avatar>
        <AvatarFallback>{initials}</AvatarFallback>
      </Avatar>
      <div className="grid flex-1 text-start text-sm leading-tight">
        <span className="truncate font-medium">{name}</span>
        <span className="truncate text-xs">{email}</span>
      </div>
    </>
  )

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />
            }
          >
            {identity}
            <ChevronsUpDownIcon className="ms-auto size-4" />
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
                  {identity}
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link to="/settings" />}>
                <SettingsIcon />
                Settings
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
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
