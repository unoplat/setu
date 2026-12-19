import { CollapseAllButton } from "@/components/app-ui/project-group"
import { ProjectFilter } from "@/components/projects-home/project-filter"
import { ReasonDot } from "@/components/projects-home/needs-you"
import { REASON_STYLE } from "@/components/projects-home/needs-you-reason"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  NEEDS_YOU_REASONS,
  type NeedsYouFilter,
  type NeedsYouGroups,
} from "@/lib/needs-you"
import { TASK_TYPE_CLASS, TASK_TYPE_ICON } from "@/lib/tasks"
import { cn } from "@/lib/utils"
import type { ProjectSummary } from "@/lib/projects"

export type NeedsYouReasonFilter = NeedsYouFilter

const BugIcon = TASK_TYPE_ICON.Bug

/**
 * The chip look of the Inbox's filters (inbox-filters.tsx): outlined and
 * muted, filled with the foreground once pressed.
 */
const CHIP_CLASS =
  "h-7 text-muted-foreground aria-pressed:border-transparent aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background max-md:h-9 max-md:px-2 max-md:text-compact"

function isReasonFilter(value: string): value is NeedsYouReasonFilter {
  return (
    value === "all" ||
    value === "bugs" ||
    (NEEDS_YOU_REASONS as readonly string[]).includes(value)
  )
}

/**
 * "Needs you" heading with "Collapse all" and the project filter beside it,
 * its count line, and the reason chips under them (Paper: Envision-Erpnext,
 * Home — Needs you header).
 */
export function NeedsYouHeader({
  groups,
  all,
  countsByProject,
  loading,
  projects,
  selected,
  onSelectedChange,
  reason,
  onReasonChange,
  shownProjects,
}: {
  /** Needs you on the picked Projects, every reason. */
  groups: NeedsYouGroups
  /** Needs you on every Project. */
  all: NeedsYouGroups
  countsByProject: ReadonlyMap<string, number>
  loading: boolean
  projects: readonly ProjectSummary[]
  /** Project names picked; [] for every Project. */
  selected: readonly string[]
  onSelectedChange: (projects: string[]) => void
  reason: NeedsYouReasonFilter
  onReasonChange: (reason: NeedsYouReasonFilter) => void
  /** The Project groups the list shows now, for "Collapse all". */
  shownProjects: readonly string[]
}) {
  // Keep the actions with the heading and let the count use the full width.
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 max-md:gap-x-2">
        <h2
          id="needs-you-heading"
          className="col-start-1 row-start-1 text-dialog/7 font-bold tracking-tight whitespace-nowrap text-foreground max-md:text-xl/6"
        >
          Needs you
        </h2>
        <p
          className="col-span-2 row-start-2 text-sm/5 wrap-anywhere text-muted-foreground max-md:text-compact"
          aria-live="polite"
        >
          {loading ? "\u00a0" : countLine(groups, selected, projects)}
        </p>
        <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-1.5 max-md:gap-1">
          <CollapseAllButton list="needs-you" projects={shownProjects} />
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
      </div>
      {loading || groups.total === 0 ? null : (
        // On a phone the chips stay on one line and scroll sideways rather
        // than leave one chip alone on a second line.
        <div className="no-scrollbar max-md:-mx-4 max-md:scroll-fade-x max-md:overflow-x-auto max-md:px-4">
          <ToggleGroup
            aria-label="Show"
            variant="outline"
            size="sm"
            spacing={1.5}
            value={[reason]}
            className="flex-wrap max-md:w-max max-md:flex-nowrap"
            onValueChange={(value) => {
              // Pressing the chip that is on asks for none; one stays chosen.
              const next = value[0]
              if (next !== undefined && isReasonFilter(next))
                onReasonChange(next)
            }}
          >
            <ToggleGroupItem value="all" className={CHIP_CLASS}>
              All
              <ChipCount value={groups.total} />
            </ToggleGroupItem>
            {NEEDS_YOU_REASONS.map((value) => (
              <ToggleGroupItem key={value} value={value} className={CHIP_CLASS}>
                <ReasonDot reason={value} />
                {REASON_STYLE[value].label}
                <ChipCount value={groups.counts[value]} />
              </ToggleGroupItem>
            ))}
            <ToggleGroupItem value="bugs" className={CHIP_CLASS}>
              <BugIcon
                aria-hidden="true"
                className={cn(
                  "size-3.5 group-aria-pressed/toggle:text-background",
                  TASK_TYPE_CLASS.Bug
                )}
              />
              Bugs
              <ChipCount value={groups.bugs} />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}
    </div>
  )
}

function ChipCount({ value }: { value: number }) {
  return (
    <span className="text-meta font-semibold text-muted-foreground tabular-nums group-aria-pressed/toggle:text-background group-aria-pressed/toggle:opacity-60">
      {value}
    </span>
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
  const where = selected.length ? ` in ${projectNames(selected, projects)}` : ""
  if (total === 0) {
    return where
      ? `Nothing${where} right now.`
      : "Nothing across your projects right now."
  }
  const tasks = `${total} ${total === 1 ? "task" : "tasks"}`
  const verb = total === 1 ? "is" : "are"
  return `${tasks}${where} that ${verb} overdue, due soon, waiting on your review, blocked, or open bugs.`
}
