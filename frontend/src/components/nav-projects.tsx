import { Link, useMatchRoute } from "@tanstack/react-router"
import { FolderIcon, PlusIcon } from "lucide-react"

import { openCreateProject } from "@/components/create-project/store"
import { PROJECT_SECTIONS } from "@/components/project-sections"
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar"
import { NavViews } from "@/components/views/nav-views"
import type { ProjectSummary } from "@/lib/projects"

// Paper: "Projects and Project Sections". The open project stays highlighted
// in whichever of its sections the user is, and only that project lists its
// sections beneath it, and after them the Custom Views this user saved on it.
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
          <li className="px-2.5 py-2 text-compact text-muted-foreground">
            No projects yet
          </li>
        ) : null}
        {projects.map((item) => {
          const params = { name: item.name }
          const open = Boolean(
            matchRoute({ to: "/projects/$name", params, fuzzy: true })
          )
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
              {open ? (
                <SidebarMenuSub>
                  {PROJECT_SECTIONS.map((section) => (
                    <SidebarMenuSubItem key={section.title}>
                      <SidebarMenuSubButton
                        isActive={Boolean(
                          matchRoute({
                            to: section.to,
                            params,
                            fuzzy: !section.exact,
                          }) ||
                          (section.detail &&
                            matchRoute({ to: section.detail, params }))
                        )}
                        render={<Link to={section.to} params={params} />}
                      >
                        {section.icon}
                        <span>{section.title}</span>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  ))}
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
