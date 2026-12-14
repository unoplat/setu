import * as React from "react"

import { ForYou } from "@/components/projects-home/for-you"
import { Greeting, GreetingSkeleton } from "@/components/projects-home/greeting"
import { MilestonesDue } from "@/components/projects-home/milestones-due"
import { NeedsYouList } from "@/components/projects-home/needs-you"
import {
  NeedsYouHeader,
  type NeedsYouReasonFilter,
} from "@/components/projects-home/needs-you-header"
import { useDueMilestones } from "@/lib/milestones"
import { filterNeedsYouByReason, useNeedsYou } from "@/lib/needs-you"
import { useBlockedTaskCount, type ProjectSummary } from "@/lib/projects"

const NO_PROJECTS: readonly string[] = []

/**
 * Home with Projects (Paper: C1b · Home — All projects; C1b · Phone 1–5). With
 * room in Home's own width, the greeting has Inbox and My todos beside it,
 * then a divider and "Needs you" with "Milestones due" on the right.
 * Narrower, one column: greeting, the cards, Needs you, Milestones due. The
 * Projects themselves are in the sidebar, so Home does not list them.
 */
export function ProjectsHome({
  projects,
  fullName,
  selected,
  onSelectedChange,
}: {
  /** Undefined while the Projects load. */
  projects: readonly ProjectSummary[] | undefined
  fullName: string | null
  /** Project names Needs you and Milestones due cover; [] for every one. */
  selected: readonly string[]
  onSelectedChange: (projects: string[]) => void
}) {
  const { data: blocked } = useBlockedTaskCount()
  const { data: allDue } = useDueMilestones(NO_PROJECTS)
  const needsYou = useNeedsYou(selected)
  const [reason, setReason] = React.useState<NeedsYouReasonFilter>("all")
  const shown = React.useMemo(
    () => filterNeedsYouByReason(needsYou.groups, reason),
    [needsYou.groups, reason]
  )
  const shownProjects = React.useMemo(
    () => shown.projects.map((group) => group.project),
    [shown]
  )

  return (
    // The columns follow the room Home has, not the window: with the sidebar
    // open a laptop is too narrow for Needs you beside Milestones due. Past
    // 80rem the content stops growing, so a row's title and status stay
    // within reach of each other.
    <main className="@container flex min-h-0 flex-1 flex-col overflow-y-auto px-12 py-10 max-lg:px-6 max-md:px-4 max-md:pt-6 max-md:pb-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 max-md:gap-7">
        <div className="flex flex-col items-stretch gap-7 @4xl:flex-row @4xl:items-center @4xl:justify-between @4xl:gap-8 @4xl:border-b @4xl:pb-7">
          <div className="min-w-0 flex-1 wrap-anywhere @4xl:pb-5.5">
            {projects ? (
              <Greeting
                fullName={fullName}
                projectCount={projects.length}
                blockedCount={blocked?.message ?? null}
                nothingNeedsYou={
                  !needsYou.isLoading && needsYou.all.total === 0
                }
                nextMilestone={allDue?.message[0] ?? null}
              />
            ) : (
              <GreetingSkeleton />
            )}
          </div>
          <div className="min-w-0 flex-1 @4xl:max-w-140">
            <ForYou />
          </div>
        </div>
        <div className="flex flex-col items-stretch gap-8 @5xl:flex-row @5xl:items-start @5xl:gap-12">
          <section
            aria-labelledby="needs-you-heading"
            className="flex w-full max-w-4xl min-w-0 grow flex-col gap-5 self-stretch max-md:gap-4"
          >
            <NeedsYouHeader
              groups={needsYou.groups}
              all={needsYou.all}
              countsByProject={needsYou.countsByProject}
              loading={needsYou.isLoading}
              projects={projects ?? []}
              selected={selected}
              onSelectedChange={onSelectedChange}
              reason={reason}
              onReasonChange={setReason}
              shownProjects={shownProjects}
            />
            <NeedsYouList
              groups={shown}
              isLoading={needsYou.isLoading}
              error={needsYou.error}
              reason={reason}
            />
          </section>
          <div className="w-full max-w-4xl shrink-0 empty:hidden @5xl:w-95">
            <MilestonesDue projects={selected} />
          </div>
        </div>
      </div>
    </main>
  )
}
