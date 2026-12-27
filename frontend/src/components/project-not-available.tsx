import { Link } from "@tanstack/react-router"
import { LockIcon } from "lucide-react"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { SidebarTrigger } from "@/components/ui/sidebar"

/**
 * Paper L2 · 04b: a project (or a record in it) this user cannot open, inside
 * the app shell with the sidebar intact. One message whether the project does
 * not exist or the user is not a member, and the project's name never shows:
 * only the id already in the address. Not `/no-access`, which is for users
 * without Envision at all.
 */
export function ProjectNotAvailable({ project }: { project: string }) {
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 md:h-16">
        <SidebarTrigger />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap whitespace-nowrap">
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/" />}>Projects</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate" title={project}>
                {project}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-lg">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LockIcon />
            </EmptyMedia>
            <EmptyTitle className="text-3xl font-semibold tracking-tight">
              Project not available
            </EmptyTitle>
            <EmptyDescription className="text-base">
              This project doesn’t exist, or you haven’t been added to it. Ask
              an Envision Administrator to add you from the project’s Settings →
              Members.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <ActionButton
              tone="inverse"
              size="lg"
              nativeButton={false}
              render={<Link to="/" />}
            >
              Go to my projects
            </ActionButton>
          </EmptyContent>
        </Empty>
      </main>
    </>
  )
}
