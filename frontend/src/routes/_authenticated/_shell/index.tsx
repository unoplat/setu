import { createFileRoute, Link } from "@tanstack/react-router"
import { FolderIcon, LayoutGridIcon, LockIcon, PlusIcon } from "lucide-react"

import { openCreateProject } from "@/components/create-project/store"
import { HotkeyHint } from "@/components/hotkey-hint"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useProjects } from "@/lib/projects"

// Paper: "00 — Empty Projects" (Home Page). The Projects landing screen.
export const Route = createFileRoute("/_authenticated/_shell/")({
  component: ProjectsPage,
})

function ProjectsPage() {
  const { auth } = Route.useRouteContext()
  const canReadProjects = auth.access?.canReadProjects ?? true
  const canCreateProjects = auth.access?.canCreateProjects ?? true
  const { data: projects, error, isLoading } = useProjects(canReadProjects)

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between border-b px-4">
        <div className="flex items-center gap-3">
          <SidebarTrigger />
          <h1 className="text-sm font-medium">Projects</h1>
        </div>
        {canCreateProjects ? (
          <Button variant="outline" size="sm" onClick={openCreateProject}>
            <PlusIcon />
            New project
            <HotkeyHint command="project.new" className="-me-1" />
          </Button>
        ) : null}
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        {!canReadProjects ? (
          <Empty className="max-w-lg">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LockIcon />
              </EmptyMedia>
              <EmptyTitle className="text-3xl font-semibold tracking-tight">
                Project access required
              </EmptyTitle>
              <EmptyDescription className="text-base">
                Your account can open Envision, but doesn&apos;t have permission
                to view ERPNext Projects. Ask an administrator to assign you the
                Projects User role in Frappe Desk.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : isLoading ? null : error ? (
          <Empty className="max-w-lg">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayoutGridIcon />
              </EmptyMedia>
              <EmptyTitle>Couldn&apos;t load projects</EmptyTitle>
              <EmptyDescription>{frappeErrorMessage(error)}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : projects?.length ? (
          <ProjectList projects={projects} />
        ) : (
          <Empty className="max-w-lg">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayoutGridIcon />
              </EmptyMedia>
              <EmptyTitle className="text-3xl font-semibold tracking-tight">
                No projects yet
              </EmptyTitle>
              <EmptyDescription className="text-base">
                {canCreateProjects
                  ? "Create a project to bring tasks, milestones, and team updates into one shared workspace."
                  : "Projects you have access to will appear here."}
              </EmptyDescription>
            </EmptyHeader>
            {canCreateProjects ? (
              <EmptyContent>
                <Button size="lg" onClick={openCreateProject}>
                  <PlusIcon />
                  Create project
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        )}
      </main>
    </>
  )
}

// Interim list until the populated Projects screen is designed.
function ProjectList({
  projects,
}: {
  projects: readonly { name: string; project_name: string }[]
}) {
  return (
    <ul className="grid w-full max-w-lg gap-1 self-start">
      {projects.map((project) => (
        <li key={project.name}>
          <Link
            to="/projects/$name"
            params={{ name: project.name }}
            className="flex items-center gap-3 rounded-2xl px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            <FolderIcon className="size-4 text-muted-foreground" />
            {project.project_name}
          </Link>
        </li>
      ))}
    </ul>
  )
}
