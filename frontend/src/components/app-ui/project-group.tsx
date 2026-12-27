import type * as React from "react"
import {
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import {
  useCollapsedGroups,
  useGroupCollapseActions,
  type GroupedListId,
} from "@/lib/group-collapse-store"
import { projectAccent } from "@/lib/project-accent"
import { cn } from "@/lib/utils"

/**
 * One Project's rows in a list that mixes Projects (Paper: Envision-Erpnext,
 * "Project groups"): a header with a chevron, the Project's colour square,
 * its name, a count pill and a summary on the right, then the rows indented
 * under it. Open unless the user folded it in `list`, which remembers it
 * (lib/group-collapse-store.ts). A Project is never a column or a label
 * repeated in each row.
 */
export function ProjectGroup({
  list,
  project,
  groupId,
  marker,
  title,
  count,
  summary,
  children,
  flush = false,
  className,
}: {
  list: GroupedListId
  /** The Project's name; null for rows on no Project. */
  project: string | null
  /** What the list remembers the group's folding by; the Project's name. */
  groupId?: string
  /** Drawn instead of the Project's colour square, for groups that are not
   *  a Project (My tasks by due date). */
  marker?: React.ReactNode
  title: string
  count: number
  /** The right side of the header. */
  summary?: React.ReactNode
  children: React.ReactNode
  /** The header as a bar the width of its rows, which are not indented. */
  flush?: boolean
  className?: string
}) {
  const key = groupId ?? project ?? ""
  const collapsed = useCollapsedGroups(list)
  const { groupToggled } = useGroupCollapseActions()
  const open = !collapsed.includes(key)
  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => groupToggled(list, key, next)}
      className={cn("flex flex-col", className)}
    >
      <CollapsibleTrigger
        className={cn(
          "group/project-group flex min-h-9 w-full items-center gap-2 rounded-md px-1 text-start outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11",
          flush &&
            "min-h-10.5 rounded-lg bg-muted/50 px-3.5 hover:bg-muted max-md:rounded-none max-md:px-4"
        )}
      >
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open/project-group:rotate-90"
        />
        {marker ?? (
          <span
            aria-hidden="true"
            className={cn(
              "size-2.5 shrink-0 rounded-[3px]",
              project ? projectAccent(project).fill : "bg-muted-foreground/50"
            )}
          />
        )}
        <span
          title={title}
          className="min-w-0 truncate text-sm font-semibold text-foreground"
        >
          {title}
        </span>
        <span className="shrink-0 rounded-full bg-muted px-1.5 text-meta/4 font-medium text-muted-foreground tabular-nums">
          {count}
        </span>
        {summary ? (
          <span className="ms-auto flex min-w-0 shrink-0 items-center gap-2.5 ps-3 text-xs text-muted-foreground">
            {summary}
          </span>
        ) : null}
      </CollapsibleTrigger>
      <CollapsibleContent className={flush ? undefined : "ps-6 max-md:ps-3"}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

/**
 * "Collapse all" while any of `projects` is open in `list`, "Expand all"
 * once every one is folded. Sits with the list's header actions, beside its
 * Project filter. On a phone it is the icon alone, named for screen readers
 * and in a tooltip, at the 44px touch size. With fewer than two groups there
 * is nothing to fold all at once, so it is left out.
 */
export function CollapseAllButton({
  list,
  projects,
  className,
}: {
  list: GroupedListId
  /** The groups the list shows now, by their `groupId` (the Project's name,
   *  "" for none). */
  projects: readonly string[]
  className?: string
}) {
  const collapsed = useCollapsedGroups(list)
  const { allCollapsed, allExpanded } = useGroupCollapseActions()
  const isMobile = useIsMobile()
  if (projects.length < 2) return null
  const allFolded = projects.every((project) => collapsed.includes(project))
  const label = allFolded ? "Expand all" : "Collapse all"
  const icon = allFolded ? <ChevronsUpDownIcon /> : <ChevronsDownUpIcon />
  const onClick = () =>
    allFolded ? allExpanded(list) : allCollapsed(list, projects)
  if (isMobile) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-touch"
              aria-label={label}
              className={cn("shrink-0 text-muted-foreground", className)}
              onClick={onClick}
            />
          }
        >
          {icon}
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    )
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("shrink-0 text-muted-foreground", className)}
      onClick={onClick}
    >
      {icon}
      {label}
    </Button>
  )
}
