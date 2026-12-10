import { Progress as ProgressPrimitive } from "@base-ui/react/progress"
import { Link } from "@tanstack/react-router"
import { differenceInCalendarDays, format, parseISO } from "date-fns"

import { ProgressIndicator, ProgressTrack } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { useDueMilestones, type DueMilestone } from "@/lib/milestones"
import { projectAccent } from "@/lib/project-accent"
import { cn } from "@/lib/utils"

/** Due this close (in days), a milestone's date is shown as near. */
const NEAR_DAYS = 7

const SKELETON_ROWS = [0, 1, 2]

/**
 * "Milestones due" (Paper: C1b · Home — All projects, right rail): the four
 * open milestones due soonest on the picked Projects (every Project with
 * none), each with a calendar date, how far off it is, its Project and
 * progress (linked Tasks Done, as the Milestones page counts them). "All
 * milestones" opens one Project's list, so it shows only with exactly one
 * Project picked.
 */
export function MilestonesDue({ projects }: { projects: readonly string[] }) {
  const { data, isLoading, error } = useDueMilestones(projects)
  const milestones = data?.message ?? []
  const [only] = projects
  if (!isLoading && (error || milestones.length === 0)) return null
  return (
    <section
      aria-labelledby="milestones-due-heading"
      className="flex flex-col gap-1"
    >
      <div className="flex items-baseline justify-between gap-3 pb-2 max-md:h-11 max-md:items-center max-md:pb-0">
        <h2
          id="milestones-due-heading"
          className="text-subtitle font-semibold text-foreground max-md:text-xl/6 max-md:font-bold max-md:tracking-tight"
        >
          Milestones due
        </h2>
        {projects.length === 1 && only !== undefined ? (
          <Link
            to="/projects/$name/milestones"
            params={{ name: only }}
            className="rounded-sm text-compact font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:flex max-md:h-11 max-md:items-center max-md:ps-3 max-md:text-sm dark:text-sidebar-primary"
          >
            All milestones
          </Link>
        ) : null}
      </div>
      <ul className="flex flex-col">
        {isLoading
          ? SKELETON_ROWS.map((row) => (
              <li
                key={row}
                aria-hidden="true"
                className="flex items-center gap-3.5 border-t py-2.5"
              >
                <Skeleton className="size-13" />
                <span className="flex grow flex-col gap-2">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-full" />
                </span>
              </li>
            ))
          : milestones.map((milestone) => (
              <li key={milestone.name} className="border-t">
                <MilestoneRow milestone={milestone} />
              </li>
            ))}
      </ul>
    </section>
  )
}

function MilestoneRow({ milestone }: { milestone: DueMilestone }) {
  const due = milestone.due_date ?? ""
  const date = parseISO(due)
  const days = differenceInCalendarDays(date, new Date())
  const overdue = days < 0
  const near = !overdue && days <= NEAR_DAYS
  const progress = Math.round(milestone.progress)
  const accent = projectAccent(milestone.project)
  return (
    <Link
      to="/projects/$name/milestones/$milestone"
      params={{ name: milestone.project, milestone: milestone.name }}
      className="flex items-center gap-3.5 py-2.5 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-md:py-3"
    >
      <time
        dateTime={due}
        className={cn(
          "flex w-13 shrink-0 flex-col items-center rounded-lg py-1.5",
          overdue
            ? "bg-destructive/12 text-destructive"
            : near
              ? "bg-warning/12 text-warning"
              : "bg-muted text-foreground"
        )}
      >
        <span
          className={cn(
            "text-meta/3.5 font-medium uppercase max-md:text-xs/3.5",
            !overdue && !near && "text-muted-foreground"
          )}
        >
          {format(date, "MMM")}
        </span>
        <span className="text-xl/6 font-bold">{format(date, "d")}</span>
      </time>
      <span className="flex min-w-0 grow basis-0 flex-col gap-1.5 max-md:gap-2">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium text-foreground max-md:text-subtitle">
            {milestone.subject}
          </span>
          <span
            className={cn(
              "shrink-0 text-xs whitespace-nowrap",
              overdue
                ? "text-destructive"
                : near
                  ? "text-warning"
                  : "text-muted-foreground"
            )}
          >
            {distance(days)}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn("size-2 shrink-0 rounded-xs", accent.fill)}
          />
          <span className="w-19 shrink-0 truncate text-xs text-muted-foreground">
            {milestone.project_name}
          </span>
          {/* The bar takes the Project's colour, so the vendored Progress
              (always a primary indicator) is composed from its parts. */}
          <ProgressPrimitive.Root
            value={progress}
            aria-label={`${milestone.subject}: ${progress}% complete`}
            className="grow"
          >
            <ProgressTrack className="h-1 rounded-xs">
              <ProgressIndicator className={cn("rounded-xs", accent.fill)} />
            </ProgressTrack>
          </ProgressPrimitive.Root>
          <span className="w-8.5 shrink-0 text-right text-xs text-foreground tabular-nums">
            {progress}%
          </span>
        </span>
      </span>
    </Link>
  )
}

/** "in 4 days", "today", "2 days overdue", "in 5 weeks". */
function distance(days: number): string {
  if (days === 0) return "today"
  if (days === 1) return "tomorrow"
  if (days === -1) return "1 day overdue"
  if (days < 0) return `${-days} days overdue`
  if (days < 14) return `in ${days} days`
  return `in ${Math.round(days / 7)} weeks`
}
