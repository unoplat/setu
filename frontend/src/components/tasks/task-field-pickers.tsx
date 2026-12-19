import * as React from "react"
import { addDays, nextMonday } from "date-fns"
import { CheckIcon, FlagIcon, XIcon } from "lucide-react"

import { fromIsoDay, toIsoDay } from "@/components/milestones/form"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { TodoRangeCalendar } from "@/components/app-ui/todo-controls"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useAssignees, type Assignee } from "@/lib/assignees"
import { formatWeekdayDay } from "@/lib/todos"
import {
  BOARD_COLUMNS,
  PRIORITY_CLASS,
  TASK_PRIORITIES,
  boardColumnOf,
  type BoardStatus,
  type TaskPriority,
} from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { TaskStatusIcon } from "./task-status-badge"

// Paper 09n–09p (desktop) and "Proposed · Subtasks" 1–3 (mobile-views): a
// Task's Status, Priority, Assignees and Due date changed where the Task is
// listed. On desktop a closed list is a Base UI Menu (arrow keys, type-ahead,
// number keys) and a search or a calendar is a Popover; on a phone each is a
// bottom Drawer. `mobile` is read once by the caller, not per picker. The
// calendar is the Todo pickers' (TodoRangeCalendar), sized for touch.

interface Choice<V extends string> {
  value: V
  label: string
  icon: React.ReactNode
}

const STATUS_CHOICES: Choice<BoardStatus>[] = BOARD_COLUMNS.map((column) => ({
  value: column.status,
  label: column.title,
  icon: <TaskStatusIcon column={column.id} className="size-4 md:size-3.5" />,
}))

// Urgent first, as a menu of how much attention it needs.
const PRIORITY_CHOICES: Choice<TaskPriority>[] = [...TASK_PRIORITIES]
  .reverse()
  .map((priority) => ({
    value: priority,
    label: priority,
    icon: (
      <FlagIcon
        className={cn("size-4 md:size-3.5", PRIORITY_CLASS[priority])}
      />
    ),
  }))

/** The sheet's heading and the Task it edits. */
function SheetHeading({
  title,
  subtitle,
}: {
  title: string
  subtitle?: string
}) {
  return (
    <div className="flex shrink-0 flex-col gap-0.5 px-5 pt-2 pb-3">
      <DrawerTitle>{title}</DrawerTitle>
      {subtitle ? <DrawerDescription>{subtitle}</DrawerDescription> : null}
    </div>
  )
}

/**
 * A bottom sheet on a phone. Focus goes to the sheet, not its first field,
 * so a search input does not raise the keyboard over it.
 */
function PickerDrawer({
  trigger,
  title,
  subtitle,
  open,
  onOpenChange,
  children,
}: {
  trigger: React.ReactElement
  title: string
  subtitle?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerTrigger render={trigger} />
      <DrawerContent initialFocus={false}>
        <SheetHeading title={title} subtitle={subtitle} />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-safe-bottom">
          <div className="pb-4">{children}</div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

/**
 * One of a closed list (Status, Priority). Desktop: a Menu of radio items
 * that 1–n also pick. Phone: a sheet of 48px radio buttons.
 */
function ChoicePicker<V extends string>({
  trigger,
  title,
  subtitle,
  choices,
  value,
  onChange,
  mobile,
}: {
  trigger: React.ReactElement
  title: string
  subtitle: string
  choices: Choice<V>[]
  value: V | undefined
  onChange: (value: V) => void
  mobile: boolean
}) {
  const [open, setOpen] = React.useState(false)
  function pick(next: V) {
    setOpen(false)
    if (next !== value) onChange(next)
  }

  if (mobile) {
    return (
      <PickerDrawer
        trigger={trigger}
        title={title}
        subtitle={subtitle}
        open={open}
        onOpenChange={setOpen}
      >
        <div
          role="radiogroup"
          aria-label={title}
          className="flex flex-col gap-px"
        >
          {choices.map((choice) => {
            const on = choice.value === value
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(choice.value)}
                className={cn(
                  "flex h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-subtitle outline-none hover:bg-muted focus-visible:bg-muted",
                  on && "bg-muted"
                )}
              >
                {choice.icon}
                {choice.label}
                {on ? <CheckIcon className="ms-auto size-4" /> : null}
              </button>
            )
          })}
        </div>
      </PickerDrawer>
    )
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent
        aria-label={title}
        className="w-52"
        onKeyDown={(event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return
          const index = Number(event.key) - 1
          if (Number.isInteger(index) && index >= 0 && index < choices.length) {
            event.preventDefault()
            pick(choices[index].value)
          }
        }}
      >
        <DropdownMenuRadioGroup
          value={value ?? null}
          onValueChange={(next: V) => pick(next)}
        >
          {choices.map((choice, index) => (
            <DropdownMenuRadioItem key={choice.value} value={choice.value}>
              {choice.icon}
              {choice.label}
              <DropdownMenuShortcut>{index + 1}</DropdownMenuShortcut>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function StatusPicker({
  trigger,
  status,
  subject,
  onChange,
  mobile,
}: {
  trigger: React.ReactElement
  /** ERPNext's Status; Overdue reads as Todo. */
  status: string
  subject: string
  onChange: (status: BoardStatus) => void
  mobile: boolean
}) {
  const column = boardColumnOf(status)
  const current = BOARD_COLUMNS.find((c) => c.id === column)?.status
  return (
    <ChoicePicker
      trigger={trigger}
      title="Move to"
      subtitle={subject}
      choices={STATUS_CHOICES}
      value={current}
      onChange={onChange}
      mobile={mobile}
    />
  )
}

export function PriorityPicker({
  trigger,
  priority,
  subject,
  onChange,
  mobile,
}: {
  trigger: React.ReactElement
  priority: string | null
  subject: string
  onChange: (priority: TaskPriority) => void
  mobile: boolean
}) {
  return (
    <ChoicePicker
      trigger={trigger}
      title="Priority"
      subtitle={subject}
      choices={PRIORITY_CHOICES}
      value={TASK_PRIORITIES.find((p) => p === priority)}
      onChange={onChange}
      mobile={mobile}
    />
  )
}

/** A Popover on desktop, a sheet on a phone, around the same content. */
function PopoverOrDrawer({
  trigger,
  title,
  subtitle,
  open,
  onOpenChange,
  align,
  mobile,
  children,
}: {
  trigger: React.ReactElement
  title: string
  subtitle: string
  open: boolean
  onOpenChange: (open: boolean) => void
  align: "start" | "end"
  mobile: boolean
  children: React.ReactNode
}) {
  if (mobile) {
    return (
      <PickerDrawer
        trigger={trigger}
        title={title}
        subtitle={subtitle}
        open={open}
        onOpenChange={onOpenChange}
      >
        {children}
      </PickerDrawer>
    )
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align={align} aria-label={title}>
        {children}
      </PopoverContent>
    </Popover>
  )
}

/**
 * Who is assigned, searched by name or email. Picking someone toggles them
 * and saves at once, so the list stays open to pick more. The picks are held
 * here while it is open, so quick clicks each build on the last.
 */
export function AssigneePicker({
  trigger,
  project,
  value,
  subject,
  onChange,
  mobile,
}: {
  trigger: React.ReactElement
  project: string
  /** User ids, first assigned first. */
  value: string[]
  subject: string
  onChange: (assignees: string[]) => void
  mobile: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const { data, isLoading } = useAssignees(project)
  // While open: who was assigned as it opened (listed first, kept in place)
  // and the picks made since.
  const [pinned, setPinned] = React.useState<string[]>([])
  const [picked, setPicked] = React.useState<string[]>(value)
  const current = open ? picked : value

  const people = React.useMemo(() => {
    const byName = new Map<string, Assignee>(
      (data?.message ?? []).map((p) => [p.name, p])
    )
    for (const name of current) {
      if (!byName.has(name)) {
        byName.set(name, { name, full_name: "", user_image: null })
      }
    }
    const all = [...byName.values()]
    return [
      ...all.filter((p) => pinned.includes(p.name)),
      ...all.filter((p) => !pinned.includes(p.name)),
    ]
  }, [data, current, pinned])

  function commit(next: string[]) {
    setPicked(next)
    onChange(next)
  }

  function toggle(name: string) {
    commit(
      current.includes(name)
        ? current.filter((user) => user !== name)
        : [...current, name]
    )
  }

  return (
    <PopoverOrDrawer
      trigger={trigger}
      title="Assignees"
      subtitle={subject}
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setPinned(value)
          setPicked(value)
        }
        setOpen(next)
      }}
      align="start"
      mobile={mobile}
    >
      <Command>
        <CommandInput placeholder="Assign to…" />
        <CommandList>
          <CommandEmpty>
            {isLoading ? "Loading people…" : "No one matches."}
          </CommandEmpty>
          {people.map((person) => (
            <CommandItem
              key={person.name}
              value={person.name}
              keywords={[person.full_name]}
              onSelect={() => toggle(person.name)}
              data-checked={current.includes(person.name)}
            >
              <AssigneeAvatar person={person} />
              <span className="truncate">
                {person.full_name || person.name}
              </span>
            </CommandItem>
          ))}
        </CommandList>
      </Command>
      {current.length ? (
        <button
          type="button"
          onClick={() => {
            commit([])
            setOpen(false)
          }}
          className="flex h-12 w-full items-center gap-2 rounded-xl border-t px-3 text-subtitle text-muted-foreground outline-none hover:bg-muted focus-visible:bg-muted md:h-9 md:rounded-lg md:text-compact"
        >
          <XIcon className="size-4 md:size-3.5" />
          Unassign everyone
        </button>
      ) : null}
    </PopoverOrDrawer>
  )
}

/** Today, Tomorrow and Next week, then a month to pick from, and Clear. */
export function DuePicker({
  trigger,
  value,
  subject,
  maxDate,
  onChange,
  mobile,
}: {
  trigger: React.ReactElement
  /** "YYYY-MM-DD", or "". */
  value: string
  subject: string
  /** "YYYY-MM-DD": a Subtask may not be due after its parent. */
  maxDate?: string
  onChange: (due: string) => void
  mobile: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const selected = fromIsoDay(value)
  const max = fromIsoDay(maxDate ?? "")
  const [month, setMonth] = React.useState<Date>(
    () => selected ?? max ?? new Date()
  )

  function pick(next: string) {
    setOpen(false)
    if (next !== value) onChange(next)
  }

  // Compared as ISO days, so a parent due today still offers Today.
  const today = new Date()
  const shortcuts = [
    { label: "Today", iso: toIsoDay(today) },
    { label: "Tomorrow", iso: toIsoDay(addDays(today, 1)) },
    { label: "Next week", iso: toIsoDay(nextMonday(today)) },
  ].filter(({ iso }) => !maxDate || iso <= maxDate)

  return (
    <PopoverOrDrawer
      trigger={trigger}
      title="Due date"
      subtitle={subject}
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(selected ?? max ?? new Date())
        setOpen(next)
      }}
      align="end"
      mobile={mobile}
    >
      <div className="flex flex-col gap-1">
        <div className="grid grid-cols-3 gap-2 px-1 md:flex md:flex-col md:gap-px md:px-0">
          {shortcuts.map(({ label, iso }) => {
            const on = iso === value
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => pick(iso)}
                className={cn(
                  "flex flex-col items-start gap-0.5 rounded-xl border border-transparent bg-muted px-3 py-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:flex-row md:items-center md:justify-between md:rounded-lg md:bg-transparent md:px-2 md:py-0 md:hover:bg-muted",
                  on &&
                    "border-sidebar-primary bg-sidebar-primary/20 md:border-transparent md:bg-muted"
                )}
              >
                <span className="text-sm font-medium md:text-compact md:font-normal">
                  {label}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatWeekdayDay(iso)}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-1 border-t pt-1">
          <TodoRangeCalendar
            mobile={mobile}
            mode="single"
            selected={selected}
            onSelect={(day) => (day ? pick(toIsoDay(day)) : undefined)}
            month={month}
            onMonthChange={setMonth}
            disabled={max ? { after: max } : undefined}
          />
        </div>
        {value ? (
          <button
            type="button"
            onClick={() => pick("")}
            className="flex h-12 w-full items-center gap-2 rounded-xl border-t px-3 text-subtitle text-muted-foreground outline-none hover:bg-muted focus-visible:bg-muted md:h-8 md:rounded-lg md:px-2 md:text-compact"
          >
            <XIcon className="size-4 md:size-3.5" />
            Clear due date
          </button>
        ) : null}
      </div>
    </PopoverOrDrawer>
  )
}
