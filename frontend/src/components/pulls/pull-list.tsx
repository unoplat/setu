import * as React from "react"

import { RepositoryLink } from "@/components/github/github-parts"
import { ProjectHeader } from "@/components/project-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useCommand, useScope } from "@/lib/commands"
import { frappeErrorMessage, isNotAvailableError } from "@/lib/frappe-error"
import { useFrappeDoc } from "@/lib/frappe-query"
import { isRepositoryDetails, useProjectGitHub } from "@/lib/github"
import {
  filterPulls,
  groupPulls,
  loadedPulls,
  usePulls,
  type PullFilters,
} from "@/lib/pulls"
import { queryKeys } from "@/lib/query-keys"
import { moveRowFocus } from "@/lib/row-focus"
import { PullListFilters } from "./pull-filters"
import { CountedHeading, RefreshPulls, StaleNotice } from "./pull-parts"
import { PullRow } from "./pull-row"
import { PullsGate, PullsMessage } from "./pulls-gate"

interface PullListProps {
  project: string
  filters: PullFilters
  onChange: (next: PullFilters) => void
}

/** A project's open pull requests (Paper: PR · 9, 13 and 14a). */
export function PullListScreen(props: PullListProps) {
  const { project } = props
  const { data: doc } = useFrappeDoc<{ project_name: string }>(
    "Project",
    project
  )
  const repository = useProjectGitHub(project).data?.message.repository
  return (
    <>
      <ProjectHeader
        name={project}
        projectName={doc?.project_name ?? project}
        section="Pull requests"
      >
        {repository && isRepositoryDetails(repository) ? (
          <span className="max-md:hidden">
            <RepositoryLink
              fullName={repository.full_name}
              url={repository.html_url}
              fallback="GitHub repository"
              className="text-compact text-muted-foreground"
            />
          </span>
        ) : null}
        <RefreshPulls
          label="Refresh pull requests"
          queryKey={queryKeys.github.pulls.lists}
        />
      </ProjectHeader>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <PullsGate project={project}>
          <PullList {...props} />
        </PullsGate>
      </main>
    </>
  )
}

function PullList({ project, filters, onChange }: PullListProps) {
  const {
    data,
    error,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = usePulls(project)
  const list = React.useRef<HTMLDivElement>(null)
  const move = (delta: number) =>
    moveRowFocus(list.current, "a[data-pull]", delta)
  useScope("pull-requests")
  useCommand("pulls.nextRow", () => move(1))
  useCommand("pulls.nextRowArrow", () => move(1))
  useCommand("pulls.prevRow", () => move(-1))
  useCommand("pulls.prevRowArrow", () => move(-1))

  // Rows read before access was lost are no longer the viewer's to see.
  if (error && (!data || isNotAvailableError(error)))
    return (
      <PullsMessage
        title="Couldn’t load pull requests"
        description={frappeErrorMessage(error)}
      >
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </PullsMessage>
    )
  if (!data)
    return (
      <div role="status" className="flex flex-col gap-3 p-4 md:p-10">
        <span className="sr-only">Loading pull requests…</span>
        {[1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-16" />
        ))}
      </div>
    )

  const { viewer, total } = data.pages[data.pages.length - 1]
  const pulls = loadedPulls(data.pages)
  if (!pulls.length)
    return (
      <PullsMessage
        title="No open pull requests"
        description="Pull requests opened on GitHub show up here."
      />
    )

  const groups = groupPulls(filterPulls(pulls, filters, viewer), viewer)
  const authors = [...new Set(pulls.map((pull) => pull.author))].sort()
  const summary = hasNextPage
    ? `Showing ${pulls.length} of ${total}`
    : `${total} open`
  return (
    <div ref={list} className="flex flex-col gap-6 px-4 py-4 md:px-10 md:py-7">
      <PullListFilters
        filters={filters}
        onChange={onChange}
        authors={authors}
        summary={summary}
      />
      {error ? (
        <StaleNotice error={error} onRetry={() => void refetch()} />
      ) : null}
      {groups.map((group) => (
        <section key={group.label}>
          <CountedHeading
            count={group.pulls.length}
            className="border-b pb-3 text-sm"
          >
            {group.label}
          </CountedHeading>
          <ul className="divide-y border-b">
            {group.pulls.map((pull) => (
              <PullRow
                key={pull.number}
                project={project}
                pull={pull}
                viewer={viewer}
                filters={filters}
              />
            ))}
          </ul>
        </section>
      ))}
      {groups.length ? null : (
        <PullsMessage
          title="No pull requests match these filters"
          description={
            hasNextPage
              ? "Only the pull requests loaded so far are searched."
              : undefined
          }
        >
          <Button
            variant="outline"
            onClick={() => onChange({ sort: filters.sort })}
          >
            Clear filters
          </Button>
        </PullsMessage>
      )}
      {hasNextPage ? (
        <div className="flex items-center justify-center gap-3 text-compact text-muted-foreground">
          {summary}
          <Button
            variant="outline"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
