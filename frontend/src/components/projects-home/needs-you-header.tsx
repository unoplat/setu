import { ProjectFilter } from "@/components/projects-home/project-filter"
import type { NeedsYouGroups } from "@/lib/needs-you"
import type { ProjectSummary } from "@/lib/projects"

/**
 * "Needs you" heading, its count line, and the project filter (Paper: C1b ·
 * Home — All projects, Needs you header).
 */
export function NeedsYouHeader({
  groups,
  all,
  countsByProject,
  loading,
  projects,
  selected,
  onSelectedChange,
}: {
  /** Needs you on the picked Projects. */
  groups: NeedsYouGroups
  /** Needs you on every Project. */
  all: NeedsYouGroups
  countsByProject: ReadonlyMap<string, number>
  loading: boolean
  projects: readonly ProjectSummary[]
  /** Project names picked; [] for every Project. */
  selected: readonly string[]
  onSelectedChange: (projects: string[]) => void
}) {
  return (
    <div className="flex items-end justify-between gap-6 max-md:gap-3">
      <div className="flex min-w-0 grow basis-0 flex-col gap-1">
        <h2
          id="needs-you-heading"
          className="text-dialog/7 font-bold tracking-tight text-foreground max-md:text-xl/6"
        >
          Needs you
        </h2>
        <p
          className="text-sm/5 text-muted-foreground max-md:text-compact"
          aria-live="polite"
        >
          {loading ? "\u00a0" : countLine(groups, selected, projects)}
        </p>
      </div>
      {projects.length > 1 ? (
        <ProjectFilter
          projects={projects}
          selected={selected}
          onSelectedChange={onSelectedChange}
          all={all}
          countsByProject={countsByProject}
          loading={loading}
        />
      ) : null}
    </div>
  )
}

/** "envision and unoplat-code-confluence", or "4 projects" past two. */
function projectNames(
  selected: readonly string[],
  projects: readonly ProjectSummary[]
): string {
  if (selected.length > 2) return `${selected.length} projects`
  const titles = selected.map(
    (name) => projects.find((p) => p.name === name)?.project_name ?? name
  )
  return titles.join(" and ")
}

function countLine(
  groups: NeedsYouGroups,
  selected: readonly string[],
  projects: readonly ProjectSummary[]
): string {
  const { total } = groups
  const where = selected.length
    ? `in ${projectNames(selected, projects)}`
    : null
  if (total === 0) {
    return where
      ? `Nothing ${where} right now.`
      : "Nothing across your projects right now."
  }
  const things = `${total} ${total === 1 ? "thing" : "things"}`
  if (where) return `${things} ${where}.`
  const count = groups.projectCount
  return `${things} across ${count} ${count === 1 ? "project" : "projects"}, most urgent first.`
}
