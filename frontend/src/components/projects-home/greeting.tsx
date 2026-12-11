import { Skeleton } from "@/components/ui/skeleton"
import { dueHint, type DueMilestone } from "@/lib/milestones"

/**
 * Home's opening (Paper: C1b · Home — All projects): a greeting by the time
 * of day and one sentence on where things stand, from the data the screen
 * loads. A clause with nothing to say is dropped.
 */
export function Greeting({
  fullName,
  projectCount,
  blockedCount,
  nothingNeedsYou,
  nextMilestone,
}: {
  fullName: string | null
  projectCount: number
  /** Null while the count loads. */
  blockedCount: number | null
  /** Whether Needs you, on every Project, has loaded empty. */
  nothingNeedsYou: boolean
  nextMilestone: DueMilestone | null
}) {
  const firstName = fullName?.trim().split(/\s+/)[0]
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-[2.5rem]/11 font-bold tracking-tight text-foreground max-md:text-[1.75rem]/8 max-md:tracking-tighter">
        {greetingFor(new Date())}
        {firstName ? `, ${firstName}` : ""}
      </h2>
      <p className="text-subtitle/5.5 text-muted-foreground">
        <Summary
          projectCount={projectCount}
          blockedCount={blockedCount}
          nothingNeedsYou={nothingNeedsYou}
          milestone={nextMilestone}
        />
      </p>
    </div>
  )
}

export function GreetingSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <Skeleton className="h-10 w-72 max-w-full" />
      <Skeleton className="h-4 w-96 max-w-full" />
    </div>
  )
}

function greetingFor(now: Date): string {
  const hour = now.getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * "You have 4 projects. 5 tasks are blocked, and Alpha 0.4 is due in 4
 * days." With nothing for the user: "… Nothing is waiting on you, and …".
 */
function Summary({
  projectCount,
  blockedCount,
  nothingNeedsYou,
  milestone,
}: {
  projectCount: number
  blockedCount: number | null
  nothingNeedsYou: boolean
  milestone: DueMilestone | null
}) {
  const opening = `You have ${plural(projectCount, "project", "projects")}.`
  const clauses: React.ReactNode[] = []
  if (nothingNeedsYou) {
    clauses.push("Nothing is waiting on you")
  } else if (blockedCount) {
    clauses.push(
      `${plural(blockedCount, "task", "tasks")} ${blockedCount === 1 ? "is" : "are"} blocked`
    )
  }
  if (milestone?.due_date) {
    const { text } = dueHint(milestone.due_date)
    clauses.push(
      <>
        <span className="text-foreground">{milestone.subject}</span> is{" "}
        {text.replace(/^Due/, "due")}
      </>
    )
  }
  if (clauses.length === 0) return <>{opening}</>
  const [first, second] = clauses
  return (
    <>
      {opening} {first}
      {second ? <>, and {second}</> : null}.
    </>
  )
}
