import { projectAccent } from "@/lib/project-accent"
import { cn } from "@/lib/utils"

/** The colour square and Project title that place a row or card. */
export function ProjectChip({
  project,
  title,
  className,
}: {
  project: string
  title: string
  className?: string
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-xs",
          projectAccent(project).fill
        )}
      />
      <span className="truncate text-xs text-muted-foreground">{title}</span>
    </span>
  )
}
