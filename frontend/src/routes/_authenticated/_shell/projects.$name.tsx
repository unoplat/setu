import { createFileRoute, Outlet } from "@tanstack/react-router"

import { usePageCommand } from "@/lib/command-actions"
import { useScope } from "@/lib/commands"
import { ProjectNotAvailable } from "@/components/project-not-available"
import { isNotAvailableError } from "@/lib/frappe-error"
import { useFrappeDoc } from "@/lib/frappe-query"
import { useHasPullRequests } from "@/lib/pulls"

// Layout for a single Project: its sections (Tasks, Settings, ...) are child
// routes, and the sidebar lists them under the project (Paper: "Projects and
// Project Sections").
//
// Paper L2 · 04b: when the project cannot be opened, missing or not one the
// user is a member of, every route under it shows "Project not available"
// instead, with the sidebar intact. The Project read is the one the project's
// screens already make for its title, so this costs no extra request; it is
// refetched when the user's memberships change (useMembershipEvents), so a
// removal shows here too. While it loads the section renders as usual.
export const Route = createFileRoute("/_authenticated/_shell/projects/$name")({
  component: ProjectLayout,
})

function ProjectLayout() {
  const { name } = Route.useParams()
  const { error } = useFrappeDoc<{ name: string }>("Project", name)
  const navigate = Route.useNavigate()
  useScope("project")
  usePageCommand(
    "nav.messageBoard",
    () => void navigate({ to: "/projects/$name/messages", params: { name } }),
    !isNotAvailableError(error)
  )
  usePageCommand(
    "nav.pullRequests",
    () => void navigate({ to: "/projects/$name/pulls", params: { name } }),
    useHasPullRequests(name)
  )
  if (isNotAvailableError(error)) return <ProjectNotAvailable project={name} />
  return <Outlet />
}
