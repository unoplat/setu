import * as React from "react"
import { Link, useMatchRoute } from "@tanstack/react-router"
import { ChevronRightIcon, FolderIcon, PlusIcon } from "lucide-react"

import { openCreateProject } from "@/components/create-project/store"
import { UnreadBadge } from "@/components/unread-badge"
import { useBoardCounts, useBoardEvents } from "@/lib/messages"
import { PROJECT_SECTIONS } from "@/components/project-sections"
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar"
import { NavViews } from "@/components/views/nav-views"
import { useHasPullRequests } from "@/lib/pulls"
import type { ProjectSummary } from "@/lib/projects"

// Paper: "Projects and Project Sections". The open project stays highlighted
// in whichever of its sections the user is, and only that project lists its
// sections beneath it, and after them the Custom Views this user saved on it.
// The project's name still goes straight to its Tasks; the chevron beside it
// shows or hides the sections without leaving the page, so on a phone the
// user can reach any section from the drawer in one more tap.
// Paper L2 · 01: with no projects the group stays, with a quiet "No projects
// yet" line; only Envision Administrators get the New project +.
export function NavProjects({
  projects,
  loading = false,
  canCreate = false,
}: {
  projects: readonly ProjectSummary[]
  /** Still fetching: the empty line waits, so it never flashes. */
  loading?: boolean
  canCreate?: boolean
}) {
  const matchRoute = useMatchRoute()
  useBoardEvents()
  const { data: counts } = useBoardCounts()
  // What the user chose with a chevron, keyed by project and whether it was
  // open then: going into or out of a project lets it follow the route again.
  const [toggled, setToggled] = React.useState<Record<string, boolean>>({})
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Projects</SidebarGroupLabel>
      {canCreate ? (
        <SidebarGroupAction title="New project" onClick={openCreateProject}>
          <PlusIcon />
          <span className="sr-only">New project</span>
        </SidebarGroupAction>
      ) : null}
      <SidebarMenu>
        {!loading && projects.length === 0 ? (
          <li className="px-3 py-2 text-compact text-muted-foreground">
            No projects yet
          </li>
        ) : null}
        {projects.map((item) => {
          const params = { name: item.name }
          const open = Boolean(
            matchRoute({ to: "/projects/$name", params, fuzzy: true })
          )
          const key = `${item.name}:${open}`
          const expanded = toggled[key] ?? open
          return (
            <SidebarMenuItem key={item.name}>
              <SidebarMenuButton
                tooltip={item.project_name}
                isActive={open}
                render={<Link to="/projects/$name" params={params} />}
              >
                <FolderIcon />
                <span>{item.project_name}</span>
              </SidebarMenuButton>
              <SidebarMenuAction
                aria-expanded={expanded}
                aria-label={
                  expanded
                    ? `Hide ${item.project_name} sections`
                    : `Show ${item.project_name} sections`
                }
                onClick={() =>
                  setToggled((prev) => ({ ...prev, [key]: !expanded }))
                }
              >
                <ChevronRightIcon
                  className={
                    expanded
                      ? "rotate-90 transition-transform"
                      : "transition-transform"
                  }
                />
              </SidebarMenuAction>
              {expanded ? (
                <SidebarMenuSub>
                  <ProjectSections
                    project={item.name}
                    unread={counts?.message[item.name] ?? 0}
                  />
                  <NavViews project={item.name} />
                </SidebarMenuSub>
              ) : null}
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}

/** The open project's sections. Its own component: one request per open project. */
function ProjectSections({
  project,
  unread,
}: {
  project: string
  /** Unread Message Board threads. */
  unread: number
}) {
  const matchRoute = useMatchRoute()
  const hasPullRequests = useHasPullRequests(project)
  const params = { name: project }
  return PROJECT_SECTIONS.filter(
    (section) => !section.requiresGitHub || hasPullRequests
  ).map((section) => (
    <SidebarMenuSubItem key={section.title}>
      <SidebarMenuSubButton
        isActive={Boolean(
          matchRoute({ to: section.to, params, fuzzy: !section.exact }) ||
          (section.detail && matchRoute({ to: section.detail, params }))
        )}
        render={<Link to={section.to} params={params} />}
      >
        {section.icon}
        <span>{section.title}</span>
        {section.to === "/projects/$name/messages" && unread ? (
          <span className="ms-auto">
            <UnreadBadge count={unread} />
          </span>
        ) : null}
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  ))
}
