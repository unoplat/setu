import { useRef } from "react"
import { createFileRoute, Outlet, useMatchRoute } from "@tanstack/react-router"

import { CreateProjectDialog } from "@/components/create-project/create-project-dialog"
import { EnvisionSidebar } from "@/components/envision-sidebar"
import { FeedbackDialog } from "@/components/feedback/feedback-dialog"
import { GlobalCommands } from "@/components/global-commands"
import { MobileTabBar } from "@/components/mobile-tab-bar"
import { PushPrompt } from "@/components/push/push-prompt"
import { SearchPalette } from "@/components/search/search-palette"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { ViewDialogs } from "@/components/views/view-dialogs"
import { WhatsNewDialog } from "@/components/whats-new/whats-new-dialog"
import { useInboxLive } from "@/lib/inbox"
import { useMembershipEvents } from "@/lib/members"

// Pathless layout: the Envision app shell (sidebar + content area) shared by
// every product screen. Adds no URL segment. Also hosts the app-wide
// commands, the single search palette and Create Project wizard instances,
// the Custom View dialogs, What's new, the phone's tab bar and the toast stack.
export const Route = createFileRoute("/_authenticated/_shell")({
  component: ShellLayout,
})

function ShellLayout() {
  const content = useRef<HTMLElement>(null)
  // Every page keeps the unread badges live.
  useInboxLive()
  // Added to or removed from a project: the list and the open project follow.
  useMembershipEvents()
  // Reviewing a diff takes the whole width (Paper: PR · 10–12); the page's own
  // header leads back to the project.
  const fullWidth = Boolean(
    useMatchRoute()({ to: "/projects/$name/pulls/$number" })
  )
  return (
    <SidebarProvider>
      <GlobalCommands />
      {fullWidth ? null : <EnvisionSidebar />}
      {/* min-w-0: without it the inset cannot shrink below its w-full, so
          wide content (the Kanban rows) pushes the page sideways under the
          fixed sidebar instead of scrolling inside its own scroller. */}
      {/* max-md:mb: room for the phone's tab bar; index.css sets
          --tab-bar-h only while the bar is shown. */}
      {/* While the offer is visible, let viewport-height boards shrink by
          its actual height, including when its text wraps on a phone. */}
      <SidebarInset
        ref={content}
        tabIndex={-1}
        className="min-w-0 max-md:mb-(--tab-bar-h)"
      >
        <PushPrompt
          onClosed={() => content.current?.focus({ preventScroll: true })}
        />
        <Outlet />
      </SidebarInset>
      <MobileTabBar />
      <SearchPalette />
      <CreateProjectDialog />
      <FeedbackDialog />
      <WhatsNewDialog />
      <ViewDialogs />
      {/* Toasts stand clear of the tab bar; 24px and 16px are sonner's own
          offsets, which they keep wherever the bar is not shown. */}
      <Toaster
        position="bottom-right"
        offset={{ bottom: "calc(var(--tab-bar-h, 0px) + 24px)" }}
        mobileOffset={{ bottom: "calc(var(--tab-bar-h, 0px) + 16px)" }}
      />
    </SidebarProvider>
  )
}
