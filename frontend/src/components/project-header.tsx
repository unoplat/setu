import * as React from "react"
import { Link } from "@tanstack/react-router"

import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { ChevronLeftIcon, MenuIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { useDetailHeadHidden } from "@/lib/detail-head"
import type { ProjectSection } from "@/components/project-sections"
import type { TaskAncestor } from "@/lib/tasks"

// Paper: "Application Header" on the project screens — the sidebar toggle,
// a Projects › project › section breadcrumb, and the section's own actions
// (e.g. "New milestone") at the far end. A record inside a section adds one
// more crumb (Projects › project › Milestones › "Beta build ready"), and the
// section becomes a link back to its list. A Subtask's parents come between
// (Paper 09l: Tasks › Prepare release checklist › Draft Android release notes).
export function ProjectHeader({
  name,
  projectName,
  section,
  page,
  ancestors = [],
  badge,
  children,
}: {
  name: string
  projectName: string
  section: string
  /**
   * The open record's title and ID, and the section's list it belongs to.
   * The ID heads the phone header once the title has scrolled away.
   */
  page?: { title: string; id?: string; sectionTo: ProjectSection["to"] }
  /** A Subtask's parents, the top-level Task first, each opening its page. */
  ancestors?: TaskAncestor[]
  /** Shown after the last crumb: a Custom View's "Only you". */
  badge?: React.ReactNode
  /** The section's actions, aligned to the end of the header. */
  children?: React.ReactNode
}) {
  return (
    <>
      <PhoneHeader
        name={name}
        projectName={projectName}
        section={section}
        page={page}
      >
        {children}
      </PhoneHeader>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4 max-md:hidden">
        <SidebarTrigger />
        <div className="@container flex min-w-0 flex-1 items-center gap-3">
          <Breadcrumb className="min-w-0">
            <BreadcrumbList
              className={cn(
                "flex-nowrap whitespace-nowrap @max-2xs:gap-0 @2xs:@max-sm:gap-1",
                (badge || ancestors.length > 0) && "@sm:@max-lg:gap-1"
              )}
            >
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link to="/" />}>
                  Projects
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="shrink-0">
                <BreadcrumbLink
                  className={cn(
                    "max-w-[min(22cqw,16rem)] truncate",
                    badge && page && "@max-lg:max-w-16"
                  )}
                  title={projectName}
                  render={<Link to="/projects/$name" params={{ name }} />}
                >
                  {projectName}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className={page ? "shrink-0" : "min-w-0"}>
                {page ? (
                  <BreadcrumbLink
                    className="truncate @max-2xs:max-w-9"
                    title={section}
                    render={
                      <Link
                        to={page.sectionTo}
                        params={{ name }}
                        search={
                          page.sectionTo === "/projects/$name/messages"
                            ? true
                            : undefined
                        }
                      />
                    }
                  >
                    {section}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="truncate" title={section}>
                    {section}
                  </BreadcrumbPage>
                )}
              </BreadcrumbItem>
              {page && ancestors.length > 0 ? (
                <ParentTasks name={name} ancestors={ancestors} />
              ) : null}
              {page ? (
                <>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem className="min-w-0">
                    <BreadcrumbPage className="truncate" title={page.title}>
                      {page.title}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </>
              ) : null}
            </BreadcrumbList>
          </Breadcrumb>
          {badge}
        </div>
        {children ? (
          <div className="ms-auto flex shrink-0 items-center gap-2">
            {children}
          </div>
        ) : null}
      </header>
    </>
  )
}

function ParentTasks({
  name,
  ancestors,
}: {
  name: string
  ancestors: TaskAncestor[]
}) {
  // On narrow headers (or very deep tasks), keep the whole parent trail
  // reachable without spending the current title's space on separators.
  const showInlineParents = ancestors.length <= 3
  const menuClass = showInlineParents ? "@4xl:hidden" : undefined

  return (
    <>
      {showInlineParents &&
        ancestors.map((ancestor) => (
          <React.Fragment key={ancestor.name}>
            <BreadcrumbSeparator className="@max-4xl:hidden" />
            <BreadcrumbItem className="shrink-0 @max-4xl:hidden">
              <BreadcrumbLink
                title={ancestor.subject}
                className="max-w-[min(9cqw,12rem)] truncate"
                render={
                  <Link
                    to="/projects/$name/tasks/$task"
                    params={{ name, task: ancestor.name }}
                  />
                }
              >
                {ancestor.subject}
              </BreadcrumbLink>
            </BreadcrumbItem>
          </React.Fragment>
        ))}
      <BreadcrumbSeparator className={menuClass} />
      <BreadcrumbItem className={menuClass}>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Parent tasks">
            <BreadcrumbEllipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-72">
            {ancestors.map((ancestor) => (
              <DropdownMenuItem
                key={ancestor.name}
                className="wrap-anywhere"
                render={
                  <Link
                    to="/projects/$name/tasks/$task"
                    params={{ name, task: ancestor.name }}
                  />
                }
              >
                {ancestor.subject}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </BreadcrumbItem>
    </>
  )
}

/**
 * The phone's header (Paper: Shell 3, Task detail 1–2, Milestone detail 3,
 * Module detail 1): one 56px bar instead of a breadcrumb that wraps. A
 * section shows the menu button over its Project; a record shows a back
 * button to its section's list and, once its title has scrolled away, its ID
 * over its title, so what is open and its actions stay in view.
 */
function PhoneHeader({
  name,
  projectName,
  section,
  page,
  children,
}: {
  name: string
  projectName: string
  section: string
  page?: { title: string; id?: string; sectionTo: ProjectSection["to"] }
  children?: React.ReactNode
}) {
  const { toggleSidebar } = useSidebar()
  const scrolled = useDetailHeadHidden()
  const condensed = page !== undefined && scrolled

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center border-b bg-background px-1 md:hidden">
      {page ? (
        <Button
          variant="ghost"
          size="icon-touch"
          nativeButton={false}
          aria-label={`Back to ${section}`}
          render={
            <Link
              to={page.sectionTo}
              params={{ name }}
              search={
                page.sectionTo === "/projects/$name/messages" ? true : undefined
              }
            />
          }
        >
          <ChevronLeftIcon className="size-6" strokeWidth={1.75} />
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="icon-touch"
          aria-label="Open navigation"
          onClick={toggleSidebar}
        >
          <MenuIcon className="size-5" strokeWidth={1.75} />
        </Button>
      )}
      <div className="flex min-w-0 flex-1 flex-col ps-1">
        <span
          className={
            condensed
              ? "truncate font-mono text-xs text-muted-foreground"
              : "truncate text-xs font-medium text-muted-foreground"
          }
        >
          {condensed ? (page.id ?? section) : projectName}
        </span>
        <span className="truncate text-[17px] leading-5.5 font-semibold tracking-[-0.01em]">
          {condensed ? page.title : section}
        </span>
      </div>
      {children ? (
        <div className="flex shrink-0 items-center pe-1.5 *:data-[slot=dropdown-menu-trigger]:relative *:data-[slot=dropdown-menu-trigger]:after:absolute *:data-[slot=dropdown-menu-trigger]:after:size-11">
          {children}
        </div>
      ) : null}
    </header>
  )
}
