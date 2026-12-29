import * as React from "react"
import { Link, useBlocker } from "@tanstack/react-router"
import { ArrowLeftIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react"

import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
} from "@/components/confirm-dialog"
import {
  DiffCounts,
  PullChecks,
  PullStateIcon,
} from "@/components/github/github-parts"
import { PULL_STATES } from "@/components/github/pull-states"
import { useReviewDraft } from "@/components/github/review-draft"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { frappeErrorMessage, isNotAvailableError } from "@/lib/frappe-error"
import { useFrappeDoc } from "@/lib/frappe-query"
import {
  usePull,
  type PullDetail,
  type PullFilters,
  type PullTab,
} from "@/lib/pulls"
import { queryKeys } from "@/lib/query-keys"
import { cn } from "@/lib/utils"
import { PullFiles } from "./pull-files"
import { RefreshPulls, StaleNotice } from "./pull-parts"
import { PullSummary } from "./pull-summary"
import { PullTimeline } from "./pull-timeline"
import { PullsGate, PullsLoading, PullsMessage } from "./pulls-gate"

interface PullScreenProps {
  project: string
  number: number
  tab: PullTab
  onTabChange: (tab: PullTab) => void
  /** The list's filters, for the way back to it. */
  filters: PullFilters
}

/**
 * One pull request over the whole window: no project sidebar, as its diff
 * needs the width (Paper: PR · 10 to 12 and 14b).
 */
export function PullScreen({
  project,
  number,
  tab,
  onTabChange,
  filters,
}: PullScreenProps) {
  return (
    <main className="flex h-svh min-w-0 flex-col overflow-hidden text-sm">
      <TopBar project={project} number={number} filters={filters} />
      <PullsGate project={project}>
        <LoadedPull
          project={project}
          number={number}
          tab={tab}
          onTabChange={onTabChange}
        />
      </PullsGate>
    </main>
  )
}

function TopBar({
  project,
  number,
  filters,
}: Pick<PullScreenProps, "project" | "number" | "filters">) {
  const { data: doc } = useFrappeDoc<{ project_name: string }>(
    "Project",
    project
  )
  const { data: pull } = usePull(project, number)
  const list = (
    <Link
      to="/projects/$name/pulls"
      params={{ name: project }}
      search={filters}
    />
  )
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 md:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="max-md:size-11 md:-ms-2"
        nativeButton={false}
        aria-label="Back to Pull requests"
        render={list}
      >
        <ArrowLeftIcon />
      </Button>
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap whitespace-nowrap">
          <BreadcrumbItem className="min-w-0 max-md:hidden">
            <BreadcrumbLink
              className="max-w-64 truncate"
              render={<Link to="/projects/$name" params={{ name: project }} />}
            >
              {doc?.project_name ?? project}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="max-md:hidden" />
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbLink className="truncate" render={list}>
              Pull requests
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>#{number}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ms-auto flex shrink-0 items-center gap-2">
        <RefreshPulls
          label="Refresh this pull request"
          queryKey={queryKeys.github.pulls.details}
        />
        {pull ? (
          <Button
            variant="outline"
            className="max-md:min-h-11 max-md:border-0"
            nativeButton={false}
            render={
              <a href={pull.url} target="_blank" rel="noopener noreferrer" />
            }
          >
            <span className="max-md:sr-only">Open on</span> GitHub
            <ExternalLinkIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </header>
  )
}

function LoadedPull({
  project,
  number,
  tab,
  onTabChange,
}: Omit<PullScreenProps, "filters">) {
  const { data: pull, error, dataUpdatedAt, refetch } = usePull(project, number)
  const draft = useReviewDraft()
  // The diff is read when its tab is first opened, and then stays mounted: a
  // comment being typed survives a look at another tab.
  const [filesOpened, setFilesOpened] = React.useState(tab === "files")
  if (tab === "files" && !filesOpened) setFilesOpened(true)
  // A sent review starts the next one from a fresh form.
  const [review, setReview] = React.useState(1)

  const tabList = React.useRef<HTMLDivElement>(null)

  /** For a control that goes away with its tab: focus moves to the new one. */
  function goTo(next: PullTab) {
    onTabChange(next)
    tabList.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
  }

  // What was read before access was lost is no longer the viewer's to see.
  if (error && (!pull || isNotAvailableError(error)))
    return (
      <PullsMessage
        title="Couldn’t open this pull request"
        description={frappeErrorMessage(error)}
      >
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
        {/* A review written so far is kept, in case trying again works. */}
        <DiscardReview dirty={draft.dirty} />
      </PullsMessage>
    )
  if (!pull) return <PullsLoading label="Loading pull request…" />

  return (
    <Tabs
      value={tab}
      onValueChange={(next) => onTabChange(next as PullTab)}
      className="min-h-0 flex-1 gap-0"
    >
      <PullHeader
        pull={pull}
        tabList={tabList}
        onReview={tab === "files" ? undefined : () => goTo("files")}
      />
      {error ? (
        <StaleNotice
          error={error}
          onRetry={() => void refetch()}
          className="shrink-0 border-b bg-muted px-4 py-2 md:px-6"
        />
      ) : null}
      <TabPanel value="summary">
        <PullSummary project={project} pull={pull} />
      </TabPanel>
      <TabPanel value="timeline">
        <PullTimeline pull={pull} />
      </TabPanel>
      <TabPanel value="files" keepMounted>
        {filesOpened ? (
          <PullFiles
            key={review}
            project={project}
            pull={pull}
            pullReadAt={dataUpdatedAt}
            draft={draft}
            onSubmitted={() => {
              draft.clear()
              setReview(review + 1)
              goTo("summary")
            }}
          />
        ) : null}
      </TabPanel>
      {tab === "files" ? null : (
        <footer className="shrink-0 border-t bg-card px-4 pt-2 pb-safe-bottom md:hidden">
          <Button
            size="touch"
            className="mb-2 w-full"
            onClick={() => goTo("files")}
          >
            Review changes
          </Button>
        </footer>
      )}
      <DiscardReview dirty={draft.dirty} />
    </Tabs>
  )
}

function TabPanel({
  className,
  ...props
}: React.ComponentProps<typeof TabsContent>) {
  return (
    <TabsContent
      className={cn("flex min-h-0 flex-col data-hidden:hidden", className)}
      {...props}
    />
  )
}

function PullHeader({
  pull,
  tabList,
  onReview,
}: {
  pull: PullDetail
  tabList: React.Ref<HTMLDivElement>
  /** Opens the changes; none once they are open. */
  onReview?: () => void
}) {
  const commits = `${pull.commit_count} ${pull.commit_count === 1 ? "commit" : "commits"}`
  const state = PULL_STATES[pull.state]
  return (
    <>
      <div className="flex shrink-0 items-center gap-6 px-4 pt-4 md:px-6 md:pt-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg/6 font-semibold wrap-anywhere md:text-2xl">
            {pull.title}{" "}
            <span className="font-normal text-muted-foreground">
              #{pull.number}
            </span>
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-compact text-muted-foreground">
            <span className={cn("flex items-center gap-1.5", state.tone)}>
              <PullStateIcon state={pull.state} className="size-3.5" />
              {state.label}
            </span>
            <span className="font-medium text-foreground">{pull.author}</span>
            <span className="max-md:hidden">
              {pull.state === "merged"
                ? `merged ${commits} into`
                : `wants to merge ${commits} into`}
            </span>
            <code className="text-xs text-foreground max-md:hidden">
              {pull.base}
            </code>
            <span className="max-md:hidden">from</span>
            <code className="text-xs wrap-anywhere text-foreground max-md:hidden">
              {pull.head}
            </code>
            {pull.conflicts ? (
              <span className="wrap-anywhere text-warning">
                Conflicts with {pull.base}
              </span>
            ) : null}
            <PullChecks checks={pull.checks} className="md:hidden" />
            <DiffCounts
              additions={pull.additions}
              deletions={pull.deletions}
              className="md:hidden"
            />
          </p>
        </div>
        <PullChecks
          checks={pull.checks}
          className="shrink-0 text-sm max-md:hidden"
        />
        {onReview ? (
          <Button className="shrink-0 max-md:hidden" onClick={onReview}>
            Review changes
          </Button>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-4 border-b px-4 pt-3 md:px-6">
        <TabsList
          ref={tabList}
          variant="line"
          className="-ms-3 h-10! min-w-0 justify-start overflow-x-auto p-0"
        >
          <PageTab value="summary">Summary</PageTab>
          <PageTab value="timeline">Timeline</PageTab>
          <PageTab value="files">
            Files changed
            <Badge variant="secondary" className="max-md:hidden">
              {pull.changed_files}
            </Badge>
          </PageTab>
        </TabsList>
        <DiffCounts
          additions={pull.additions}
          deletions={pull.deletions}
          className="ms-auto max-md:hidden"
        />
      </div>
    </>
  )
}

function PageTab(props: { value: PullTab; children: React.ReactNode }) {
  return (
    <TabsTrigger
      data-tab={props.value}
      className="rounded-none after:bottom-0! after:bg-sidebar-primary"
      {...props}
    />
  )
}

/** Leaving the page would lose a review that was not sent: ask first. */
function DiscardReview({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker({
    // Another tab of the page is not leaving it.
    shouldBlockFn: ({ current, next }) =>
      dirty && current.pathname !== next.pathname,
    enableBeforeUnload: dirty,
    withResolver: true,
  })
  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.()
      }}
      onConfirm={async () => blocker.proceed?.()}
    >
      <ConfirmHeader
        tone="destructive"
        icon={<Trash2Icon />}
        title="Discard this review?"
        description="Your summary and pending comments haven’t been sent to GitHub. Leaving will delete them."
      />
      <ConfirmFooter
        tone="destructive"
        label="Discard review"
        pendingLabel="Discarding…"
        ready
      />
    </ConfirmDialog>
  )
}
