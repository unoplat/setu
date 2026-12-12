import * as React from "react"
import { Combobox as ComboboxPrimitive } from "@base-ui/react"
import {
  CheckIcon,
  ChevronDownIcon,
  FilterIcon,
  SearchIcon,
  XIcon,
} from "lucide-react"

import { PickerContent } from "@/components/app-ui/picker-content"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useIsMobile } from "@/hooks/use-mobile"
import { filterNeedsYou, type NeedsYouGroups } from "@/lib/needs-you"
import { projectAccent } from "@/lib/project-accent"
import type { ProjectSummary } from "@/lib/projects"
import { cn } from "@/lib/utils"

/** Squares the trigger overlaps for several Projects before it stops. */
const MAX_SQUARES = 3

interface ProjectFilterProps {
  projects: readonly ProjectSummary[]
  /** Project names picked; [] for every Project. */
  selected: readonly string[]
  onSelectedChange: (projects: string[]) => void
  /** Needs you on every Project, which the counts come from. */
  all: NeedsYouGroups
  /** Needs you items by Project name. */
  countsByProject: ReadonlyMap<string, number>
  /** While Needs you loads the counts are left out. */
  loading: boolean
}

/**
 * Which Projects "Needs you" and "Milestones due" cover (Paper: C1b · Home —
 * project filter, multi-select open; Phone 3 — Project filter). One plain
 * list, Projects with items for the user first, each with its count; none
 * picked means every Project. On a desktop a combobox whose picks apply at
 * once and keep it open; on a phone a bottom sheet whose picks apply on
 * "Show".
 */
export function ProjectFilter(props: ProjectFilterProps) {
  const isMobile = useIsMobile()
  return isMobile ? (
    <ProjectFilterSheet {...props} />
  ) : (
    <ProjectFilterCombobox {...props} />
  )
}

/** Projects with items first, most first; the rest keep the sidebar's order. */
function useOrderedProjects(
  projects: readonly ProjectSummary[],
  countsByProject: ReadonlyMap<string, number>
) {
  return React.useMemo(() => {
    const count = (project: ProjectSummary) =>
      countsByProject.get(project.name) ?? 0
    // Array.sort is stable, so ties keep the sidebar's order.
    return [...projects].sort((a, b) => count(b) - count(a))
  }, [projects, countsByProject])
}

function useProjectTitles(projects: readonly ProjectSummary[]) {
  return React.useMemo(
    () => new Map(projects.map((p) => [p.name, p.project_name])),
    [projects]
  )
}

function ProjectSquare({
  project,
  className,
}: {
  project: string
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-2 shrink-0 rounded-xs",
        projectAccent(project).fill,
        className
      )}
    />
  )
}

/** "All projects", one Project's name, or "3 projects", with its mark. */
function TriggerSummary({
  selected,
  titles,
  count,
}: {
  selected: readonly string[]
  titles: ReadonlyMap<string, string>
  count: number | null
}) {
  const [first] = selected
  const label =
    selected.length === 0
      ? "All projects"
      : selected.length === 1 && first !== undefined
        ? (titles.get(first) ?? first)
        : `${selected.length} projects`
  return (
    <>
      {selected.length === 0 ? (
        <FilterIcon className="size-3.5 text-muted-foreground max-[360px]:hidden" />
      ) : (
        <span aria-hidden="true" className="flex shrink-0">
          {selected.slice(0, MAX_SQUARES).map((project, index) => (
            <ProjectSquare
              key={project}
              project={project}
              className={cn(
                "size-2.5 rounded-[3px] outline-2 outline-background",
                index > 0 && "-ms-0.75"
              )}
            />
          ))}
        </span>
      )}
      <span className="sr-only">Filter by project: </span>
      <span className="min-w-0 truncate font-medium text-foreground">
        {label}
      </span>
      {count === null ? null : (
        <span className="text-xs font-normal text-muted-foreground tabular-nums max-[360px]:sr-only">
          <span className="sr-only">, </span>
          {count}
          <span className="sr-only"> {count === 1 ? "thing" : "things"}</span>
        </span>
      )}
    </>
  )
}

function ProjectFilterCombobox({
  projects,
  selected,
  onSelectedChange,
  all,
  countsByProject,
  loading,
}: ProjectFilterProps) {
  const ordered = useOrderedProjects(projects, countsByProject)
  const titles = useProjectTitles(projects)
  const items = React.useMemo(() => ordered.map((p) => p.name), [ordered])
  const label = React.useCallback(
    (name: string) => titles.get(name) ?? name,
    [titles]
  )
  const count = loading ? null : filterNeedsYou(all, selected).total

  return (
    <Combobox
      multiple
      items={items}
      value={[...selected]}
      onValueChange={onSelectedChange}
      itemToStringLabel={label}
      autoHighlight
    >
      <ComboboxTrigger
        render={
          <Button
            variant="outline"
            className="h-8.5 max-w-64 min-w-0 shrink [&>svg:last-child]:size-3.5"
          />
        }
      >
        <TriggerSummary selected={selected} titles={titles} count={count} />
      </ComboboxTrigger>
      <PickerContent align="end" className="w-75">
        <ComboboxInput showTrigger={false} placeholder="Find a project…">
          <InputGroupAddon>
            <SearchIcon className="size-3.5" />
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxEmpty>No projects match.</ComboboxEmpty>
        <ComboboxList>
          {(name: string) => (
            <ComboboxPrimitive.Item
              key={name}
              value={name}
              className="group/project-option flex h-8.5 w-full cursor-default items-center gap-2.5 rounded-2xl px-2.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
            >
              {/* The option is the checkbox: role="option" with
                  aria-selected, so the box is only its picture. */}
              <span
                aria-hidden="true"
                className="flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-input text-primary-foreground group-data-selected/project-option:border-primary group-data-selected/project-option:bg-primary"
              >
                <ComboboxPrimitive.ItemIndicator>
                  <CheckIcon className="size-3" strokeWidth={3} />
                </ComboboxPrimitive.ItemIndicator>
              </span>
              <ProjectSquare project={name} />
              <span className="min-w-0 grow truncate text-foreground">
                {label(name)}
              </span>
              <span className="w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {countsByProject.get(name) || ""}
              </span>
            </ComboboxPrimitive.Item>
          )}
        </ComboboxList>
        <div className="mx-1.5 flex h-10 items-center justify-between border-t ps-2.5 pe-1">
          <span
            className="text-compact text-muted-foreground"
            aria-live="polite"
          >
            {selected.length} selected
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={selected.length === 0}
            onClick={() => onSelectedChange([])}
          >
            Clear
          </Button>
        </div>
      </PickerContent>
    </Combobox>
  )
}

function ProjectFilterSheet({
  projects,
  selected,
  onSelectedChange,
  all,
  countsByProject,
  loading,
}: ProjectFilterProps) {
  const ordered = useOrderedProjects(projects, countsByProject)
  const titles = useProjectTitles(projects)
  const [open, setOpen] = React.useState(false)
  // The picks being made; they apply only on "Show".
  const [draft, setDraft] = React.useState<string[]>([])
  const [query, setQuery] = React.useState("")
  const active = selected.length > 0
  const count = loading ? null : filterNeedsYou(all, selected).total
  const draftCount = filterNeedsYou(all, draft).total

  const typed = query.trim().toLocaleLowerCase()
  const shown = typed
    ? ordered.filter((p) => p.project_name.toLocaleLowerCase().includes(typed))
    : ordered

  function onOpenChange(next: boolean) {
    if (next) {
      setDraft([...selected])
      setQuery("")
    }
    setOpen(next)
  }

  function toggle(project: string, checked: boolean) {
    setDraft((current) =>
      checked
        ? [...current, project]
        : current.filter((name) => name !== project)
    )
  }

  return (
    <>
      <Button
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => onOpenChange(true)}
        className={cn(
          "h-11 max-w-52 min-w-0 shrink",
          active && "border-sidebar-primary/60 bg-sidebar-primary/10"
        )}
      >
        <TriggerSummary selected={selected} titles={titles} count={count} />
        <ChevronDownIcon className="size-3.5 text-muted-foreground" />
      </Button>
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
        <DrawerContent className="md:hidden">
          <div className="flex h-13 shrink-0 items-center justify-between ps-5 pe-2">
            <div className="flex min-w-0 items-baseline gap-2.5">
              <DrawerTitle className="text-lg/6 font-semibold tracking-tight">
                Filter by project
              </DrawerTitle>
              <DrawerDescription className="text-compact">
                {draft.length} selected
              </DrawerDescription>
            </div>
            <DrawerClose
              render={<Button variant="ghost" size="icon-touch" />}
              aria-label="Close"
            >
              <XIcon />
            </DrawerClose>
          </div>
          <div className="shrink-0 px-5 pt-1 pb-2">
            <InputGroup className="h-11">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label="Find a project"
                placeholder="Find a project…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="text-base"
              />
            </InputGroup>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-3">
            {shown.map((project) => {
              const checked = draft.includes(project.name)
              const items = countsByProject.get(project.name) ?? 0
              return (
                <li key={project.name}>
                  <label className="flex h-12 cursor-pointer items-center gap-3 rounded-lg px-3 has-focus-visible:bg-accent">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) => toggle(project.name, next)}
                      className="size-5"
                    />
                    <ProjectSquare
                      project={project.name}
                      className="size-2.5 rounded-[3px]"
                    />
                    <span className="min-w-0 grow truncate text-subtitle text-foreground">
                      {project.project_name}
                    </span>
                    <span className="w-7 shrink-0 text-right text-compact text-muted-foreground tabular-nums">
                      {items || ""}
                    </span>
                  </label>
                </li>
              )
            })}
            {shown.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                No projects match.
              </li>
            ) : null}
          </ul>
          <div className="flex shrink-0 items-center gap-3 border-t px-5 pt-3 pb-[max(--spacing(3),env(safe-area-inset-bottom))]">
            <Button
              variant="outline"
              className="h-12 px-5 text-subtitle"
              disabled={draft.length === 0}
              onClick={() => setDraft([])}
            >
              Clear
            </Button>
            <Button
              className="h-12 grow text-subtitle font-semibold"
              onClick={() => {
                onSelectedChange(draft)
                setOpen(false)
              }}
            >
              Show {draftCount} {draftCount === 1 ? "thing" : "things"}
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  )
}
