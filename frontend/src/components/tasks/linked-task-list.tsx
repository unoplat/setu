import * as React from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ListFilterIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react"

import { useDataTable } from "@/components/data-table/data-table-provider"
import type { DataTableCheckboxFilterField } from "@/components/data-table/types"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Assignee } from "@/lib/assignees"
import { cn } from "@/lib/utils"

import { LinkedTaskEditContext } from "./linked-task-editing"
import type { LinkedTask, LinkedTaskNoun } from "./linked-task-filters"
import { MobileTaskRow } from "./subtasks-list"

// Paper mobile-views "Proposed · Milestone · Linked tasks" (first and last
// page): on a phone a milestone's linked tasks are a stacked list, not the
// desktop table (06f). It is another view of the same TanStack table, drawn
// inside DataTable's provider, so it filters, sorts and pages exactly as the
// table does, through the same URL state; only five rows show per page. Each
// row is its status, the ID over the title (opening the Task), then chips for
// Priority, Due and Assignees, editable by those who may edit, as 09k's
// Subtasks reference shows them.

/** Rows per page on a phone (Paper: "1–5 of 13 tasks"). */
export const PHONE_PAGE_SIZE = 5

/** The 44px round header actions of the phone's sections. */
const ROUND_ACTION = "size-11 rounded-full"

/** What the phone's list needs from the section around it. */
export interface LinkedTaskPhoneOptions {
  heading: string
  /** The count beside the heading. */
  count: number
  /** The heading's id, which the section is labelled by. */
  headingId: string
  /** "+" opening Create task; absent for someone who may not add. */
  onAdd?: () => void
}

/**
 * The phone section's heading row: the heading and its count, then the
 * filter and "+" actions, each 44px (Paper 1GHQ-0's header).
 */
export function LinkedTaskPhoneHeader({
  heading,
  count,
  headingId,
  onAdd,
  filter,
}: {
  heading: string
  /** Undefined while the Tasks load. */
  count: number | undefined
  headingId: string
  onAdd?: () => void
  /** The filter and sort button, once there are Tasks to filter. */
  filter?: React.ReactNode
}) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-2 border-b py-2.5">
      <div className="flex min-w-0 grow items-baseline gap-2">
        <h2
          id={headingId}
          className="text-lg/6 font-semibold tracking-[-0.01em]"
        >
          {heading}
        </h2>
        {count === undefined ? null : (
          <span className="text-sm text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </div>
      {filter}
      {onAdd ? (
        <Button
          type="button"
          size="icon-touch"
          aria-label="Add task"
          className={cn(
            ROUND_ACTION,
            "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/85"
          )}
          onClick={onAdd}
        >
          <PlusIcon className="size-4" strokeWidth={2.25} />
        </Button>
      ) : null}
    </div>
  )
}

/**
 * The list itself: the header with its filter and sort sheet, the page's
 * rows (or `empty`, when the filters hide every one), and the pager.
 */
export function LinkedTaskPhoneList({
  project,
  people,
  noun,
  empty,
  options,
}: {
  project: string
  people: ReadonlyMap<string, Assignee>
  noun: LinkedTaskNoun
  /** What shows when the filters leave no row: the table's no-match. */
  empty: React.ReactNode
  options: LinkedTaskPhoneOptions
}) {
  const { table, pagination } = useDataTable<LinkedTask, unknown>()
  const rows = table.getRowModel().rows
  const editing = React.useContext(LinkedTaskEditContext)
  const headerRef = React.useRef<HTMLDivElement>(null)

  // Paging keeps the heading in view: a page turned from the pager at the
  // foot would otherwise leave the reader looking past the shorter page.
  const previousPage = React.useRef(pagination.pageIndex)
  React.useEffect(() => {
    if (previousPage.current === pagination.pageIndex) return
    previousPage.current = pagination.pageIndex
    const header = headerRef.current
    // Below the phone header (56px), the heading is still in view.
    if (!header || header.getBoundingClientRect().top >= 56) return
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    header.scrollIntoView({
      block: "start",
      behavior: reduceMotion ? "auto" : "smooth",
    })
  }, [pagination.pageIndex])

  return (
    <div className="flex flex-col">
      <div ref={headerRef} className="scroll-mt-16">
        <LinkedTaskPhoneHeader
          {...options}
          filter={<PhoneFilterSheet noun={noun} />}
        />
      </div>
      {rows.length === 0 ? (
        <div className="border-b">{empty}</div>
      ) : (
        <ul aria-labelledby={options.headingId} className="flex flex-col">
          {rows.map((row) => (
            <MobileTaskRow
              key={row.id}
              task={row.original}
              project={project}
              people={people}
              save={editing?.save}
              mobile
              compact
            />
          ))}
        </ul>
      )}
      <PhonePager noun={noun} />
    </div>
  )
}

/**
 * "1–5 of 13 tasks", then previous, "Page 1 of 3" and next, as 44px round
 * buttons (Paper). Hidden while every row fits on one page.
 */
function PhonePager({ noun }: { noun: LinkedTaskNoun }) {
  const { table, pagination } = useDataTable<LinkedTask, unknown>()
  const count = table.getPrePaginatedRowModel().rows.length
  if (count <= pagination.pageSize) return null

  const pageCount = Math.max(table.getPageCount(), 1)
  const first = pagination.pageIndex * pagination.pageSize + 1
  const last = Math.min(first + pagination.pageSize - 1, count)
  const page = Math.min(pagination.pageIndex + 1, pageCount)

  return (
    <nav
      aria-label={`${noun[0]?.toUpperCase()}${noun.slice(1)}s pages`}
      className="@container flex min-h-18.5 items-center justify-between gap-2"
    >
      <p className="min-w-0 text-sm text-muted-foreground tabular-nums">
        {first}–{last} of {count}
        <span className={count < 100 ? "@max-[320px]:sr-only" : "sr-only"}>
          {" "}
          {noun}s
        </span>
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-touch"
          aria-label="Previous page"
          className={cn(ROUND_ACTION, "border-input disabled:opacity-40")}
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.previousPage()}
        >
          <ChevronLeftIcon className="size-5" />
        </Button>
        <p
          aria-live="polite"
          className="text-center text-sm font-medium whitespace-nowrap tabular-nums @min-[320px]:min-w-21"
        >
          <span
            className={pageCount >= 10 ? "sr-only" : "@max-[320px]:sr-only"}
          >
            Page{" "}
          </span>
          {page} of {pageCount}
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon-touch"
          aria-label="Next page"
          className={cn(ROUND_ACTION, "border-input disabled:opacity-40")}
          disabled={!table.getCanNextPage()}
          onClick={() => table.nextPage()}
        >
          <ChevronRightIcon className="size-5" />
        </Button>
      </div>
    </nav>
  )
}

/** A sort the sheet offers: a column and the names of its two directions. */
const SORTS = [
  { id: "due", label: "Due date", asc: "Soonest first", desc: "Latest first" },
  { id: "priority", label: "Priority", asc: "Low first", desc: "Urgent first" },
  {
    id: "status",
    label: "Status",
    asc: "Backlog first",
    desc: "Cancelled first",
  },
  { id: "subject", label: "Title", asc: "A to Z", desc: "Z to A" },
] as const

/**
 * The inbox's 28px pill, filled with the foreground once pressed (Paper 10c),
 * here at the sheet's 36px for a thumb.
 */
const SHEET_CHIP =
  "h-9 text-muted-foreground aria-pressed:border-transparent aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90 aria-pressed:hover:text-background"

/**
 * The header's filter button and the bottom sheet it opens: the search,
 * the sort, and the toolbar's Status, Type, Priority and Assignee filters, each
 * written to the table as the desktop toolbar writes them. The dot counts
 * the active filters.
 */
function PhoneFilterSheet({ noun }: { noun: LinkedTaskNoun }) {
  const { table, columnFilters, filterFields, sorting } = useDataTable<
    LinkedTask,
    unknown
  >()
  const [open, setOpen] = React.useState(false)
  const active = columnFilters.length
  const search = columnFilters.find((filter) => filter.id === "subject")?.value
  const sort = sorting[0]
  const sortDef = SORTS.find((entry) => entry.id === sort?.id)
  const checkboxFields = filterFields.filter(
    (field): field is DataTableCheckboxFilterField<LinkedTask> =>
      field.type === "checkbox"
  )

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon-touch"
        aria-label={
          active ? `Filter and sort, ${active} active` : "Filter and sort"
        }
        className={cn(ROUND_ACTION, "relative shrink-0")}
        onClick={() => setOpen(true)}
      >
        <ListFilterIcon className="size-4" strokeWidth={2} />
        {active ? (
          <span
            aria-hidden="true"
            className="absolute end-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-sidebar-primary px-1 text-meta leading-4 font-semibold text-white ring-2 ring-background"
          >
            {active}
          </span>
        ) : null}
      </Button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="md:hidden">
          <DrawerHeader className="text-start">
            <DrawerTitle>Filter &amp; sort</DrawerTitle>
          </DrawerHeader>
          <div className="flex flex-col gap-5 overflow-y-auto px-4 pt-4 pb-6">
            <InputGroup className="h-11 rounded-xl">
              <InputGroupAddon>
                <SearchIcon className="size-4" />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={`Search ${noun}s`}
                placeholder={`Search ${noun}s`}
                value={typeof search === "string" ? search : ""}
                onChange={(event) =>
                  table.getColumn("subject")?.setFilterValue(event.target.value)
                }
              />
            </InputGroup>

            <SheetGroup label="Sort by">
              <ToggleGroup
                aria-label="Sort by"
                variant="outline"
                spacing={1.5}
                className="flex-wrap"
                value={sort ? [sort.id] : []}
                onValueChange={(value) => {
                  const id = value[0]
                  if (typeof id === "string") {
                    table.setSorting([{ id, desc: sort?.desc ?? false }])
                  }
                }}
              >
                {SORTS.map((entry) => (
                  <ToggleGroupItem
                    key={entry.id}
                    value={entry.id}
                    className={SHEET_CHIP}
                  >
                    {entry.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              {sort && sortDef ? (
                <ToggleGroup
                  aria-label="Order"
                  variant="outline"
                  spacing={1.5}
                  className="flex-wrap"
                  value={[sort.desc ? "desc" : "asc"]}
                  onValueChange={(value) => {
                    const order = value[0]
                    if (order === "asc" || order === "desc") {
                      table.setSorting([
                        { id: sort.id, desc: order === "desc" },
                      ])
                    }
                  }}
                >
                  <ToggleGroupItem value="asc" className={SHEET_CHIP}>
                    {sortDef.asc}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="desc" className={SHEET_CHIP}>
                    {sortDef.desc}
                  </ToggleGroupItem>
                </ToggleGroup>
              ) : null}
            </SheetGroup>

            {checkboxFields.map((field) => (
              <SheetFilter key={String(field.value)} field={field} />
            ))}
          </div>
          <DrawerFooter className="flex-row gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              size="touch"
              className="flex-1 rounded-full"
              disabled={active === 0}
              onClick={() => table.resetColumnFilters()}
            >
              Clear filters
            </Button>
            <Button
              type="button"
              size="touch"
              className="flex-1 rounded-full"
              onClick={() => setOpen(false)}
            >
              Done
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </>
  )
}

function SheetGroup({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2.5">
      <p className="text-compact font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}

/** One checkbox filter as pills: any number pressed, none for all. */
function SheetFilter({
  field,
}: {
  field: DataTableCheckboxFilterField<LinkedTask>
}) {
  const { table, columnFilters } = useDataTable<LinkedTask, unknown>()
  const id = String(field.value)
  const value = columnFilters.find((filter) => filter.id === id)?.value
  const selected = Array.isArray(value) ? value.map(String) : []
  const options = field.options ?? []
  if (options.length === 0) return null
  const Option = field.component

  return (
    <SheetGroup label={field.label}>
      <ToggleGroup
        aria-label={field.label}
        multiple
        variant="outline"
        spacing={1.5}
        className="flex-wrap"
        value={selected}
        onValueChange={(next) =>
          table
            .getColumn(id)
            ?.setFilterValue(next.length ? next.map(String) : undefined)
        }
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={String(option.value)}
            value={String(option.value)}
            className={cn(SHEET_CHIP, "max-w-full")}
          >
            {Option ? (
              <Option {...option} options={options} />
            ) : (
              <span className="truncate">{option.label}</span>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </SheetGroup>
  )
}
