import * as React from "react"
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNowStrict,
  isSameYear,
} from "date-fns"
import {
  CornerDownLeftIcon,
  EllipsisIcon,
  PlusIcon,
  SearchIcon,
  SquareCheckBigIcon,
  UserMinusIcon,
  UsersIcon,
} from "lucide-react"
import { toast } from "sonner"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  ConfirmDialog,
  ConfirmFooter,
  ConfirmHeader,
  ConfirmImpact,
} from "@/components/confirm-dialog"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import { Combobox as ComboboxPrimitive } from "@base-ui/react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useCurrentUser } from "@/lib/auth"
import { plural } from "@/lib/confirm-count"
import { useDebounce } from "@/hooks/use-debounce"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  useMemberActions,
  useMemberCandidates,
  useMemberRemovalImpact,
  useProjectMembers,
  type MemberCandidate,
  type ProjectMember,
} from "@/lib/members"
import type { FrappeError } from "frappe-react-sdk"

// Paper L2 · 02, 02b, 03a and 04a: Project Settings → Members, between
// General and the Danger zone. Everyone who can open the project sees who
// its members are; only Envision Administrators (`can_manage`) get Add member
// and each row's ⋯ → Remove. Administrators open every project through their
// role, so they are never listed and there is no group for them here.

const SEARCH_DELAY_MS = 200

export function MembersSection({
  project,
  projectName,
  onRemoved,
}: {
  /** The Project's name (its id). */
  project: string
  projectName: string
  onRemoved: (user: string) => void
}) {
  const { data, error, isLoading, refetch } = useProjectMembers(project)
  const view = data?.message
  const canManage = view?.can_manage ?? false

  return (
    <section
      aria-labelledby="project-members-title"
      className="flex flex-col gap-6 border-t pt-8 md:flex-row md:gap-12"
    >
      <div className="flex shrink-0 flex-col gap-1.5 md:w-54">
        <h2
          id="project-members-title"
          className="flex items-center gap-2 text-base font-semibold"
        >
          <UsersIcon className="size-4" aria-hidden />
          Members
        </h2>
        <p className="text-compact leading-5 text-muted-foreground">
          {canManage
            ? `Envision Users who can open ${projectName}. Everyone else on the site can’t see it.`
            : `Who can open ${projectName}. Ask an Envision Administrator to add or remove people.`}
        </p>
      </div>

      <div className="flex min-w-0 grow flex-col gap-3">
        {isLoading || (!view && !error) ? (
          <>
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-42 w-full rounded-lg" />
          </>
        ) : error || !view ? (
          <div className="flex items-center gap-3 rounded-lg border px-4 py-3.5">
            <p className="grow text-sm text-destructive">
              {error
                ? frappeErrorMessage(error)
                : "Members could not be loaded."}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <MembersList
            project={project}
            projectName={projectName}
            members={view.members}
            onRemoved={onRemoved}
            canManage={canManage}
          />
        )}
      </div>
    </section>
  )
}

function MembersList({
  project,
  projectName,
  members,
  onRemoved,
  canManage,
}: {
  project: string
  projectName: string
  members: ProjectMember[]
  onRemoved: (user: string) => void
  canManage: boolean
}) {
  const { currentUser } = useCurrentUser()
  const [removing, setRemoving] = React.useState<ProjectMember | null>(null)
  const removeTrigger = React.useRef<HTMLButtonElement | null>(null)

  return (
    <>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <p className="text-sm font-medium" aria-live="polite">
          {plural(members.length, "member")}
        </p>
        {canManage ? (
          <AddMemberPicker project={project} projectName={projectName} />
        ) : null}
      </div>
      {members.length ? (
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {members.map((member) => (
            <li
              key={member.user}
              className="flex min-h-14 items-center gap-3 border-b px-4 py-2 last:border-b-0"
            >
              <AssigneeAvatar
                person={{
                  name: member.user,
                  full_name: member.full_name,
                  user_image: member.user_image,
                }}
                className="size-8 data-[size=sm]:size-8"
              />
              <div className="flex min-w-0 grow flex-col gap-px">
                <span className="truncate text-sm leading-4.5 font-medium">
                  {member.full_name}
                  {member.user === currentUser ? " (you)" : null}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {member.user}
                </span>
                <span className="truncate text-xs text-muted-foreground md:hidden">
                  <AddedBy member={member} />
                </span>
              </div>
              <span className="w-40 shrink-0 truncate text-xs text-muted-foreground max-md:hidden">
                <AddedBy member={member} />
              </span>
              {canManage ? (
                <MemberActions
                  member={member}
                  onRemove={(trigger) => {
                    removeTrigger.current = trigger
                    setRemoving(member)
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-5 text-compact leading-5 text-muted-foreground">
          {canManage
            ? `Nobody has been added yet. Until someone is, only Envision Administrators can open ${projectName}.`
            : "Nobody has been added yet."}
        </p>
      )}
      <RemoveMemberDialog
        project={project}
        projectName={projectName}
        member={removing}
        onRemoved={onRemoved}
        finalFocus={removeTrigger}
        onClose={() => setRemoving(null)}
      />
    </>
  )
}

/** "Added by Priya · 2 days ago", or "· Mar 4" once it is a week old. */
function AddedBy({ member }: { member: ProjectMember }) {
  const by = member.added_by_name.split(/\s+/)[0] || member.added_by_name
  const date = new Date(member.added_on)
  const valid = !Number.isNaN(date.getTime())
  return (
    <span
      title={
        valid
          ? `Added by ${member.added_by_name} on ${format(date, "PPpp")}`
          : undefined
      }
    >
      Added by {by}
      {valid ? <> · {addedWhen(date)}</> : null}
    </span>
  )
}

function addedWhen(date: Date): string {
  const days = differenceInCalendarDays(new Date(), date)
  if (days < 1) return "today"
  if (days < 7) return formatDistanceToNowStrict(date, { addSuffix: true })
  return format(date, isSameYear(date, new Date()) ? "MMM d" : "MMM d, yyyy")
}

/** The row's ⋯: Remove from project…, for administrators only. */
function MemberActions({
  member,
  onRemove,
}: {
  member: ProjectMember
  onRemove: (trigger: HTMLButtonElement | null) => void
}) {
  const trigger = React.useRef<HTMLButtonElement>(null)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={trigger}
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground"
            aria-label={`Actions for ${member.full_name}`}
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          variant="destructive"
          onClick={() => onRemove(trigger.current)}
        >
          <UserMinusIcon />
          Remove from project…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Paper L2 · 02b: Add member opens a searchable popover, like the assignee
 * picker. The list is the server's (enabled Envision Users who are not
 * members and not administrators), searched as the query settles. Picking
 * someone adds them at once; the popover stays open for the next person.
 */
function AddMemberPicker({
  project,
  projectName,
}: {
  project: string
  projectName: string
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [adding, setAdding] = React.useState(false)
  const settled = useDebounce(query, SEARCH_DELAY_MS)
  const { data, error, isLoading } = useMemberCandidates(project, settled, open)
  const { add } = useMemberActions(project)
  const candidates = data?.message ?? []

  async function pick(person: MemberCandidate | null) {
    if (!person || adding) return
    setAdding(true)
    try {
      await add([person.name])
      setQuery("")
      toast.success(
        `${person.full_name || person.name} can now open ${projectName}.`
      )
    } catch (failure) {
      toast.error(frappeErrorMessage(failure as FrappeError))
    } finally {
      setAdding(false)
    }
  }

  const status = error
    ? frappeErrorMessage(error)
    : isLoading
      ? "Searching…"
      : settled.trim()
        ? "No one matches."
        : "Everyone who can join is already a member."

  return (
    <Combobox
      items={candidates}
      filter={null}
      value={null as MemberCandidate | null}
      onValueChange={(person) => void pick(person)}
      itemToStringLabel={(person) => person.full_name || person.name}
      itemToStringValue={(person) => person.name}
      isItemEqualToValue={(item, current) => item.name === current.name}
      inputValue={query}
      onInputValueChange={setQuery}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
      autoHighlight
    >
      <ComboboxTrigger
        render={
          <ActionButton
            type="button"
            tone="inverse"
            className="h-8 gap-1.5 px-3 [&>svg:last-child]:hidden"
          />
        }
      >
        <PlusIcon className="size-3.5" />
        Add member
      </ComboboxTrigger>
      <ComboboxContent
        align="end"
        className="w-85 min-w-0 rounded-lg *:data-[slot=input-group]:m-0"
      >
        <div className="flex h-11 items-center gap-2 border-b px-3">
          <SearchIcon
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <ComboboxPrimitive.Input
            aria-label="Search Envision Users"
            placeholder="Search by name or email"
            className="h-full min-w-0 grow bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ComboboxEmpty className="px-3 py-4 text-compact">
          {status}
        </ComboboxEmpty>
        {candidates.length ? (
          <p className="px-3.5 pt-3 pb-1 text-xs font-medium text-muted-foreground">
            Envision Users
          </p>
        ) : null}
        <ComboboxList className="p-1.5 pt-0" aria-busy={adding || undefined}>
          {(person: MemberCandidate) => (
            <ComboboxItem
              key={person.name}
              value={person}
              disabled={adding}
              className="group/candidate min-h-11 gap-2.5 rounded-md px-2 py-1.5 pe-2"
            >
              <AssigneeAvatar
                person={{
                  name: person.name,
                  full_name: person.full_name ?? "",
                  user_image: person.user_image,
                }}
              />
              <span className="flex min-w-0 grow flex-col">
                <span className="truncate text-compact leading-4 font-medium">
                  {person.full_name || person.name}
                </span>
                <span className="truncate text-xs font-normal text-muted-foreground">
                  {person.name}
                </span>
              </span>
              <span
                aria-hidden
                className="hidden shrink-0 items-center gap-1 text-meta font-normal text-muted-foreground group-data-highlighted/candidate:flex"
              >
                <CornerDownLeftIcon className="size-3" />
                Add
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        <p className="border-t bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
          Only enabled Envision Users who aren’t members yet. Not listed? Give
          them the Envision User role in Frappe Desk first.
        </p>
      </ComboboxContent>
    </Combobox>
  )
}

/**
 * Paper L2 · 04a: the person's open tasks in this project are counted, so an
 * administrator can reassign them before removal.
 */
function RemoveMemberDialog({
  project,
  projectName,
  member,
  onRemoved,
  finalFocus,
  onClose,
}: {
  project: string
  projectName: string
  member: ProjectMember | null
  onRemoved: (user: string) => void
  finalFocus: React.RefObject<HTMLElement | null>
  onClose: () => void
}) {
  const { remove } = useMemberActions(project)
  // Kept while the dialog animates closed, after `member` is cleared.
  const [shown, setShown] = React.useState(member)
  if (member && member !== shown) setShown(member)

  async function confirm() {
    if (!shown) return
    await remove(shown.user)
    onRemoved(shown.user)
    toast.success(`${shown.full_name} was removed from ${projectName}.`)
  }

  return (
    <ConfirmDialog
      open={member !== null}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      finalFocus={finalFocus}
      onConfirm={confirm}
    >
      {shown ? (
        <RemoveMemberBody
          project={project}
          projectName={projectName}
          member={shown}
        />
      ) : null}
    </ConfirmDialog>
  )
}

/** Mounted only while the confirm is open, so the count is always fresh. */
function RemoveMemberBody({
  project,
  projectName,
  member,
}: {
  project: string
  projectName: string
  member: ProjectMember
}) {
  const impact = useMemberRemovalImpact(project, member.user)
  const open = impact.value?.open_task_count
  const first = member.full_name.split(/\s+/)[0] || member.full_name
  return (
    <>
      <ConfirmHeader
        tone="destructive"
        icon={<UserMinusIcon />}
        title={`Remove ${member.full_name} from ${projectName}?`}
        description={`${first} loses access right away. They’re unassigned from tasks and milestones and removed as project or module lead. Tasks and comments stay. You can add them back any time.`}
      />
      <ConfirmImpact
        icon={<SquareCheckBigIcon />}
        text={
          open === undefined
            ? undefined
            : open === 0
              ? `No open tasks are assigned to ${first} in ${projectName}`
              : `${first} will be unassigned from ${plural(open, "open task")} in ${projectName}`
        }
        error={impact.error}
        onRetry={impact.retry}
      />
      <ConfirmFooter
        tone="destructive"
        label="Remove member"
        pendingLabel="Removing…"
        ready={open !== undefined && !impact.error}
      />
    </>
  )
}
