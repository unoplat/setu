import * as React from "react"

import { ForYou } from "@/components/projects-home/for-you"
import { Greeting, GreetingSkeleton } from "@/components/projects-home/greeting"
import { MilestonesDue } from "@/components/projects-home/milestones-due"
import { NeedsYouList } from "@/components/projects-home/needs-you"
import { NeedsYouHeader } from "@/components/projects-home/needs-you-header"
import { useDueMilestones } from "@/lib/milestones"
import { useNeedsYou } from "@/lib/needs-you"
import { useBlockedTaskCount, type ProjectSummary } from "@/lib/projects"

const NO_PROJECTS: readonly string[] = []

/**
 * Home with Projects (Paper: C1b · Home — All projects; C1b · Phone 1–5). On
 * a desktop (`lg`) the greeting with the Inbox and My todos cards beside it,
 * a divider, then "Needs you" with "Milestones due" in a rail on the right.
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
  const projectTitles = React.useMemo(
    () => new Map((projects ?? []).map((p) => [p.name, p.project_name])),
    [projects]
  )

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-12 py-10 max-lg:px-6 max-md:gap-7 max-md:px-4 max-md:pt-6 max-md:pb-8">
      <div className="flex items-center justify-between gap-8 border-b pb-7 max-lg:flex-col max-lg:items-stretch max-lg:gap-7 max-lg:border-b-0 max-lg:pb-0">
        <div className="flex-1 px-4 pb-5.5 max-lg:px-0 max-lg:pb-0">
          {projects ? (
            <Greeting
              fullName={fullName}
              projectCount={projects.length}
              blockedCount={blocked?.message ?? null}
              nothingNeedsYou={!needsYou.isLoading && needsYou.all.total === 0}
              nextMilestone={allDue?.message[0] ?? null}
            />
          ) : (
            <GreetingSkeleton />
          )}
        </div>
        <div className="min-w-0 flex-1 lg:max-w-140">
          <ForYou />
        </div>
      </div>
      <div className="flex items-start gap-12 max-lg:flex-col max-lg:items-stretch max-lg:gap-8">
        <section
          aria-labelledby="needs-you-heading"
          className="flex min-w-0 grow flex-col gap-5 self-stretch max-md:gap-4"
        >
          <NeedsYouHeader
            groups={needsYou.groups}
            all={needsYou.all}
            countsByProject={needsYou.countsByProject}
            loading={needsYou.isLoading}
            projects={projects ?? []}
            selected={selected}
            onSelectedChange={onSelectedChange}
          />
          <NeedsYouList
            groups={needsYou.groups}
            isLoading={needsYou.isLoading}
            error={needsYou.error}
            projectTitles={projectTitles}
          />
        </section>
        <div className="w-95 shrink-0 max-lg:w-auto">
          <MilestonesDue projects={selected} />
        </div>
      </div>
    </main>
  )
}
