import { createFileRoute } from "@tanstack/react-router"
import {
  BellIcon,
  GitBranchIcon,
  KeyboardIcon,
  MessageSquareTextIcon,
  ShieldIcon,
} from "lucide-react"
import { z } from "zod"

import { AdministratorSettings } from "@/components/settings/administrator-settings"
import { FeedbackSettings } from "@/components/settings/feedback-settings"
import { GitHubAccount } from "@/components/github/github-account"
import { GitHubSettings } from "@/components/settings/github-settings"
import { NotificationSettings } from "@/components/settings/notification-settings"
import { ShortcutSettings } from "@/components/settings/shortcut-settings"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

const settingsTab = z.enum([
  "administrators",
  "notifications",
  "github",
  "feedback",
  "shortcuts",
])

// Global application settings (Project-scoped settings live under a Project).
// Feedback settings are designed in Paper on page `submit-feedback`
// (artboards 05–07); GitHub and Keyboard shortcuts on `Settings — as built`.
export const Route = createFileRoute("/_authenticated/_shell/settings")({
  validateSearch: z.object({
    tab: settingsTab.optional().catch(undefined),
    github_result: z
      .enum([
        "connected",
        "pending",
        "registration_failed",
        "installation_failed",
      ])
      .optional()
      .catch(undefined),
  }),
  component: SettingsPage,
})

function SettingsPage() {
  const { tab: requested, github_result } = Route.useSearch()
  // Administrators opens first, except on the way back from connecting
  // GitHub, whose result shows on the GitHub tab.
  const tab = requested ?? (github_result ? "github" : "administrators")
  const navigate = Route.useNavigate()
  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4">
        <SidebarTrigger />
        <h1 className="text-sm font-medium">Settings</h1>
      </header>
      <main className="flex-1 overflow-y-auto p-6">
        <Tabs
          value={tab}
          onValueChange={(value) => {
            const next = settingsTab.safeParse(value)
            if (!next.success) return
            void navigate({
              search: (prev) => ({ ...prev, tab: next.data }),
              replace: true,
            })
          }}
          className="mx-auto w-full max-w-3xl"
        >
          <TabsList variant="line">
            <TabsTrigger value="administrators">
              <ShieldIcon />
              Administrators
            </TabsTrigger>
            <TabsTrigger value="notifications">
              <BellIcon />
              Notifications
            </TabsTrigger>
            <TabsTrigger value="github">
              <GitBranchIcon />
              GitHub
            </TabsTrigger>
            <TabsTrigger value="feedback">
              <MessageSquareTextIcon />
              Feedback
            </TabsTrigger>
            <TabsTrigger value="shortcuts">
              <KeyboardIcon />
              Keyboard shortcuts
            </TabsTrigger>
          </TabsList>
          <TabsContent value="administrators" className="mt-4">
            <AdministratorSettings />
          </TabsContent>
          <TabsContent value="notifications" className="mt-4">
            <NotificationSettings />
          </TabsContent>
          <TabsContent value="github" className="mt-4">
            <GitHubSettings result={github_result} />
            <GitHubAccount />
          </TabsContent>
          <TabsContent value="feedback" className="mt-4">
            <FeedbackSettings />
          </TabsContent>
          <TabsContent value="shortcuts" className="mt-4">
            <ShortcutSettings />
          </TabsContent>
        </Tabs>
      </main>
    </>
  )
}
