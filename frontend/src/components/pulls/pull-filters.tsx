import * as React from "react"
import { ListFilterIcon } from "lucide-react"

import { Choice } from "@/components/app-ui/choice"
import { PageSearch } from "@/components/app-ui/page-search"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { useIsMobile } from "@/hooks/use-mobile"
import { useScope } from "@/lib/commands"
import { PULL_STATUSES, type PullFilters, type PullStatus } from "@/lib/pulls"

interface PullFiltersProps {
  filters: PullFilters
  onChange: (next: PullFilters) => void
  /** Everyone with a pull request in the list. */
  authors: string[]
}

const STATUS_LABELS = Object.fromEntries(
  Object.entries(PULL_STATUSES).map(([status, { label }]) => [status, label])
)

/** The list's search, filters and order. On a phone all but search are in a
 *  sheet. */
export function PullListFilters({
  summary,
  ...props
}: PullFiltersProps & {
  /** How many are open, or loaded so far. */
  summary: React.ReactNode
}) {
  const { filters, onChange } = props
  const mobile = useIsMobile()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <PageSearch
        label="Search pull requests"
        placeholder={
          mobile ? undefined : "Search title, number, author or branch"
        }
        value={filters.q ?? ""}
        onValueChange={(q) => onChange({ ...filters, q: q || undefined })}
        className="w-auto min-w-44 flex-1 max-md:h-11 md:max-w-sm"
      />
      {mobile ? (
        <FilterSheet {...props} />
      ) : (
        <>
          <StatusChoice {...props} />
          <AuthorChoice {...props} />
          <span className="ms-auto text-compact text-muted-foreground">
            {summary}
          </span>
          <SortChoice {...props} />
        </>
      )}
    </div>
  )
}

function FilterSheet(props: PullFiltersProps) {
  const [open, setOpen] = React.useState(false)
  useScope("confirm", open)
  const { q } = props.filters
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            size="icon-touch"
            variant="ghost"
            aria-label="Filter and sort"
          />
        }
      >
        <ListFilterIcon />
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="max-h-dvh overflow-y-auto rounded-t-3xl p-5 pb-safe-bottom"
        showCloseButton={false}
      >
        <div className="flex items-center justify-between">
          <SheetTitle>Filter and sort</SheetTitle>
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => props.onChange({ q })}
          >
            Reset
          </Button>
        </div>
        <div className="flex flex-col divide-y *:flex *:items-center *:justify-between *:py-2">
          <div>
            Sort by <SortChoice {...props} />
          </div>
          <div>
            Status <StatusChoice {...props} />
          </div>
          <div>
            Author <AuthorChoice {...props} />
          </div>
        </div>
        <Button size="touch" className="mb-4" onClick={() => setOpen(false)}>
          Done
        </Button>
      </SheetContent>
    </Sheet>
  )
}

function StatusChoice({ filters, onChange }: PullFiltersProps) {
  return (
    <Choice
      label="Status"
      value={filters.status ?? ""}
      items={{ "": "Any status", ...STATUS_LABELS }}
      onChange={(status) =>
        onChange({ ...filters, status: (status as PullStatus) || undefined })
      }
    />
  )
}

function AuthorChoice({ filters, onChange, authors }: PullFiltersProps) {
  return (
    <Choice
      label="Author"
      value={filters.author ?? ""}
      items={{
        "": "Any author",
        ...Object.fromEntries(authors.map((login) => [login, login])),
      }}
      onChange={(author) =>
        onChange({ ...filters, author: author || undefined })
      }
    />
  )
}

function SortChoice({ filters, onChange }: PullFiltersProps) {
  return (
    <Choice
      label="Sort by"
      value={filters.sort ?? "updated"}
      items={{
        updated: "Recently updated",
        newest: "Newest",
        oldest: "Oldest",
      }}
      onChange={(sort) =>
        onChange({
          ...filters,
          sort: sort === "newest" || sort === "oldest" ? sort : undefined,
        })
      }
    />
  )
}
