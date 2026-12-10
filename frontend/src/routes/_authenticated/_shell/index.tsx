import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"
import { FolderIcon, LayoutGridIcon, LockIcon, PlusIcon } from "lucide-react"

import { openCreateProject } from "@/components/create-project/store"
import { HotkeyHint } from "@/components/hotkey-hint"
import { ProjectsHome } from "@/components/projects-home/projects-home"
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
// Paper L2 · 01: an Envision User nobody has added to a project yet is told
// to ask an Envision Administrator; only administrators create projects.
// With projects it is Paper "C1b · Home — All projects"
// (components/projects-home); `?project=` narrows Needs you and Milestones
// due to those Projects.
export const Route = createFileRoute("/_authenticated/_shell/")({
  validateSearch: (search: Record<string, unknown>): { project?: string } => {
    const projects = parseProjectParam(search.project)
    return projects.length ? { project: formatProjectParam(projects) } : {}
  },
  component: ProjectsPage,
})

/**
 * The Projects in `?project=`, written as one comma-separated value
 * (`?project=a,b`, commas in a name escaped as %2C). The router keeps each
 * value as written and writes a list as one JSON value, so this also reads
 * repeated keys (`?project=a&project=b`), a JSON list, and a bare number.
 */
function parseProjectParam(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value]
  const names = values.flatMap((item): string[] => {
    if (typeof item === "number") return [String(item)]
    if (typeof item !== "string") return []
    if (item.startsWith("[")) {
      try {
        return parseProjectParam(JSON.parse(item))
      } catch {
        // Not a JSON list: a name that starts with "[".
      }
    }
    return item.split(",").map((name) => name.replaceAll("%2C", ","))
  })
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))]
}

function formatProjectParam(projects: readonly string[]): string {
  return projects.map((name) => name.replaceAll(",", "%2C")).join(",")
}

const NO_SELECTION: readonly string[] = []

function ProjectsPage() {
  const { auth } = Route.useRouteContext()
  const canReadProjects = auth.access?.canReadProjects ?? true
  const canCreateProjects = auth.access?.canCreateProjects ?? false
  const { data: projects, error, isLoading } = useProjects(canReadProjects)
  const { project: param } = Route.useSearch()
  const navigate = Route.useNavigate()
  // Only Projects the user can open; unknown names in the URL are ignored.
  const selected = React.useMemo(() => {
    if (!param || !projects) return NO_SELECTION
    const known = new Set(projects.map((p) => p.name))
    const kept = parseProjectParam(param).filter((name) => known.has(name))
    return kept.length ? kept : NO_SELECTION
  }, [param, projects])

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between border-b px-4">
        <div className="flex items-center gap-3">
          <SidebarTrigger />
          <h1 className="text-sm font-medium">Home</h1>
        </div>
        {canCreateProjects ? (
          <Button variant="outline" size="sm" onClick={openCreateProject}>
            <PlusIcon />
            New project
            <HotkeyHint command="project.new" className="-me-1" />
          </Button>
        ) : null}
      </header>
      {canReadProjects && !error && (isLoading || Boolean(projects?.length)) ? (
        <ProjectsHome
          projects={projects}
          fullName={auth.access?.fullName ?? null}
          selected={selected}
          onSelectedChange={(next) =>
            void navigate({
              search: (prev) => ({
                ...prev,
                project: next.length ? formatProjectParam(next) : undefined,
              }),
              replace: true,
            })
          }
        />
      ) : (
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
                  Your account can open Envision, but doesn&apos;t have
                  permission to view ERPNext Projects. Ask an administrator to
                  check your Envision role in Frappe Desk.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : error ? (
            <Empty className="max-w-lg">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <LayoutGridIcon />
                </EmptyMedia>
                <EmptyTitle>Couldn&apos;t load projects</EmptyTitle>
                <EmptyDescription>{frappeErrorMessage(error)}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Empty className="max-w-lg">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {canCreateProjects ? <LayoutGridIcon /> : <FolderIcon />}
                </EmptyMedia>
                <EmptyTitle className="text-3xl font-semibold tracking-tight">
                  No projects yet
                </EmptyTitle>
                <EmptyDescription className="text-base">
                  {canCreateProjects
                    ? "Create a project to bring tasks, milestones, and team updates into one shared workspace."
                    : "You can use Envision, but nobody has added you to a project. Ask an Envision Administrator to add you from the project’s Settings → Members."}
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
      )}
    </>
  )
}
