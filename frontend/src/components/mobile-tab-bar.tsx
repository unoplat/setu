import { Link, useMatchRoute } from "@tanstack/react-router"
import {
  BellIcon,
  CircleCheckIcon,
  HouseIcon,
  SearchIcon,
  SquareCheckIcon,
} from "lucide-react"

import { openPalette } from "@/components/search/store"
import {
  BottomNav,
  BottomNavBadge,
  BottomNavButton,
  BottomNavItem,
  BottomNavList,
} from "@/components/ui/bottom-nav"
import { UnreadBadge } from "@/components/unread-badge"
import { openViewsSheet } from "@/components/views/views-sheet-store"
import { useInboxCounts } from "@/lib/inbox"

/**
 * The phone's tab bar: Home, My tasks, My todos, Inbox and Search, under every
 * shell screen below `md` except a record's page (its own actions take the
 * bottom edge). On wider screens the sidebar does this job.
 *
 * - Hidden with CSS, not useIsMobile(), so it is there from the first paint.
 * - While it is rendered, index.css sets `--tab-bar-h` on the shell, which
 *   pads the content and shortens the boards so nothing ends up under it.
 * - Home stays lit inside a project (the phone has no Projects tab; the
 *   sidebar drawer lists them); My tasks on its Views. Search opens
 *   the search palette, so it is a button, never the current page.
 * - On My tasks, a second tap on My tasks opens its saved views sheet
 *   (Paper: "Saved views · 2 Tap My tasks tab → sheet").
 */
export function MobileTabBar() {
  const matchRoute = useMatchRoute()
  const { data: counts } = useInboxCounts()
  const unread = counts?.message.unread ?? 0

  if (
    matchRoute({ to: "/projects/$name/tasks/$task" }) ||
    matchRoute({ to: "/projects/$name/messages/$message" }) ||
    matchRoute({ to: "/projects/$name/pulls/$number" }) ||
    matchRoute({ to: "/todos/$todo" })
  ) {
    return null
  }

  const inMyTasks = Boolean(matchRoute({ to: "/my-tasks", fuzzy: true }))

  const inHome = Boolean(
    matchRoute({ to: "/" }) ||
    matchRoute({ to: "/projects/$name", fuzzy: true })
  )

  return (
    <BottomNav aria-label="Main" className="md:hidden">
      <BottomNavList>
        <BottomNavItem>
          <BottomNavButton
            isActive={inHome}
            // "/" would match every page fuzzily, so the Link only marks
            // itself on "/"; inside a project the tab is marked here.
            aria-current={inHome ? "page" : undefined}
            render={<Link to="/" activeOptions={{ exact: true }} />}
          >
            <HouseIcon />
            <span>Home</span>
          </BottomNavButton>
        </BottomNavItem>
        <BottomNavItem>
          {/* Link's default fuzzy match keeps My tasks lit on its Views. */}
          <BottomNavButton
            aria-haspopup={inMyTasks ? "dialog" : undefined}
            onClick={(event: React.MouseEvent) => {
              if (!inMyTasks) return
              event.preventDefault()
              openViewsSheet()
            }}
            render={<Link to="/my-tasks" />}
          >
            <SquareCheckIcon />
            <span>My tasks</span>
          </BottomNavButton>
        </BottomNavItem>
        <BottomNavItem>
          <BottomNavButton render={<Link to="/todos" />}>
            <CircleCheckIcon />
            <span>My todos</span>
          </BottomNavButton>
        </BottomNavItem>
        <BottomNavItem>
          <BottomNavButton render={<Link to="/inbox" />}>
            <BellIcon />
            <span>Inbox</span>
            {unread > 0 ? (
              <BottomNavBadge>
                <UnreadBadge count={unread} />
              </BottomNavBadge>
            ) : null}
          </BottomNavButton>
        </BottomNavItem>
        <BottomNavItem>
          <BottomNavButton
            type="button"
            aria-haspopup="dialog"
            onClick={openPalette}
          >
            <SearchIcon />
            <span>Search</span>
          </BottomNavButton>
        </BottomNavItem>
      </BottomNavList>
    </BottomNav>
  )
}
