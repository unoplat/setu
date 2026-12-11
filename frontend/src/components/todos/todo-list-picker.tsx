import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"
import {
  CheckIcon,
  ListIcon,
  LoaderCircleIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { TodoListPopoverContent } from "@/components/app-ui/todo-controls"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { Popover, PopoverTrigger } from "@/components/ui/popover"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  TODO_LIST_TITLE_MAX_LENGTH,
  useCreateTodoList,
  type TodoList,
} from "@/lib/todos"
import { cn } from "@/lib/utils"

/**
 * Responsive list picker shared by desktop Quick Add, TodoDetailPanel,
 * TodoMobileComposer, and the mobile "Move to list" action.
 *
 * Renders as a searchable Popover on desktop and a bottom Drawer on phones,
 * with inline "+ New list…" creation that immediately selects the created list.
 */
export function TodoListPicker({
  value,
  lists,
  looseCount,
  onChange,
  trigger,
  title = "Move to list",
  subtitle,
  align = "start",
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  /** Selected list name, or null for "Not in a list". */
  value: string | null
  lists: readonly TodoList[]
  /** Open count of todos currently in "Not in a list". */
  looseCount: number
  onChange: (listName: string | null) => void
  /** Trigger element rendered via Base UI's `render` prop. Optional for menu-driven drawers. */
  trigger?: React.ReactElement
  /** Mobile drawer heading. */
  title?: string
  /** Optional subtitle below the mobile drawer heading (e.g. todo title). */
  subtitle?: string
  align?: "start" | "center" | "end"
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const isMobile = useIsMobile()
  const createTodoList = useCreateTodoList()
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false)
  const open = controlledOpen ?? uncontrolledOpen

  const [search, setSearch] = React.useState("")
  const [creating, setCreating] = React.useState(false)
  const [newTitle, setNewTitle] = React.useState("")
  const [newNotes, setNewNotes] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  function setOpen(next: boolean) {
    if (next) {
      setSearch("")
      setCreating(false)
      setNewTitle("")
      setNewNotes("")
    }
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next)
    }
    controlledOnOpenChange?.(next)
  }

  function handleSelect(nextList: string | null) {
    onChange(nextList)
    setOpen(false)
  }

  function startCreate() {
    setNewTitle(search.trim())
    setNewNotes("")
    setCreating(true)
  }

  async function handleCreateSubmit() {
    const trimmed = newTitle.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    try {
      const created = await createTodoList({
        title: trimmed,
        notes: newNotes.trim() || undefined,
      })
      onChange(created.name)
      setOpen(false)
    } catch (error) {
      toast.error("Couldn’t create list", {
        description: frappeErrorMessage(error as FrappeError),
      })
    } finally {
      setSubmitting(false)
    }
  }

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        {trigger ? <DrawerTrigger render={trigger} /> : null}
        <DrawerContent>
          {creating ? (
            <form
              noValidate
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault()
                void handleCreateSubmit()
              }}
            >
              <div className="flex shrink-0 items-center justify-between px-5 pt-2 pb-2">
                <DrawerTitle>New list</DrawerTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCreating(false)}
                  disabled={submitting}
                >
                  Back
                </Button>
              </div>
              <div className="flex flex-col gap-3 px-5 pt-1 pb-4">
                <input
                  type="text"
                  autoFocus
                  maxLength={TODO_LIST_TITLE_MAX_LENGTH}
                  value={newTitle}
                  onChange={(event) => setNewTitle(event.target.value)}
                  placeholder="List name"
                  aria-label="List name"
                  autoComplete="off"
                  className="w-full bg-transparent text-xl/7 font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
                />
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(event) => setNewNotes(event.target.value)}
                  placeholder="Add notes about this list (optional)"
                  aria-label="List notes"
                  className="field-sizing-content max-h-24 w-full resize-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/80"
                />
              </div>
              <div className="mt-auto border-t pt-2 pb-safe-bottom">
                <DrawerFooter>
                  <Button
                    type="submit"
                    size="touch"
                    className="w-full"
                    disabled={!newTitle.trim() || submitting}
                  >
                    {submitting ? (
                      <LoaderCircleIcon className="animate-spin" />
                    ) : null}
                    Create & select
                  </Button>
                </DrawerFooter>
              </div>
            </form>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col pb-safe-bottom">
              <div className="flex shrink-0 items-start justify-between gap-2 border-b px-5 pt-2 pb-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <DrawerTitle>{title}</DrawerTitle>
                  {subtitle ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {subtitle}
                    </p>
                  ) : null}
                </div>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <DrawerClose
                        render={
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Close"
                          />
                        }
                      />
                    }
                  >
                    <XIcon />
                  </TooltipTrigger>
                  <TooltipContent>Close</TooltipContent>
                </Tooltip>
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-1">
                {lists.map((list) => {
                  const selected = value === list.name
                  return (
                    <button
                      key={list.name}
                      type="button"
                      onClick={() => handleSelect(list.name)}
                      className={cn(
                        "flex min-h-12 w-full items-center gap-3 px-5 py-3 text-start text-sm transition-colors active:bg-muted",
                        selected ? "bg-muted/70 font-semibold" : "font-medium"
                      )}
                    >
                      <ListIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-foreground">
                        {list.title}
                      </span>
                      <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
                        {list.open_count} open
                      </span>
                      <CheckIcon
                        aria-hidden="true"
                        className={cn(
                          "size-4 shrink-0 text-primary",
                          selected ? "opacity-100" : "opacity-0"
                        )}
                      />
                    </button>
                  )
                })}

                <button
                  type="button"
                  onClick={() => handleSelect(null)}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 px-5 py-3 text-start text-sm transition-colors active:bg-muted",
                    value === null ? "bg-muted/70 font-medium" : "font-normal"
                  )}
                >
                  <ListIcon className="size-4 shrink-0 text-muted-foreground/70" />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    Not in a list
                  </span>
                  <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
                    {looseCount}
                  </span>
                  <CheckIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-primary",
                      value === null ? "opacity-100" : "opacity-0"
                    )}
                  />
                </button>

                <div className="my-1 border-t" />

                <button
                  type="button"
                  onClick={startCreate}
                  className="flex min-h-12 w-full items-center gap-3 px-5 py-3 text-start text-sm font-medium text-primary transition-colors active:bg-muted"
                >
                  <PlusIcon className="size-4 shrink-0" />
                  <span>New list…</span>
                </button>
              </div>
            </div>
          )}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {trigger ? <PopoverTrigger render={trigger} /> : null}
      <TodoListPopoverContent align={align}>
        <div
          onKeyDown={(event) => {
            if (event.key === "Escape") event.stopPropagation()
          }}
        >
          {creating ? (
            <form
              noValidate
              className="flex flex-col gap-2.5 p-3"
              onSubmit={(event) => {
                event.preventDefault()
                void handleCreateSubmit()
              }}
            >
              <span className="text-xs font-medium text-muted-foreground">
                New list
              </span>
              <input
                type="text"
                autoFocus
                maxLength={TODO_LIST_TITLE_MAX_LENGTH}
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault()
                    setCreating(false)
                  }
                }}
                placeholder="List name"
                aria-label="List name"
                autoComplete="off"
                className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
              />
              <input
                type="text"
                value={newNotes}
                onChange={(event) => setNewNotes(event.target.value)}
                placeholder="Notes (optional)"
                aria-label="List notes"
                autoComplete="off"
                className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
              />
              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setCreating(false)}
                  disabled={submitting}
                >
                  Back
                </Button>
                <Button
                  type="submit"
                  size="xs"
                  disabled={!newTitle.trim() || submitting}
                >
                  {submitting ? (
                    <LoaderCircleIcon className="animate-spin" />
                  ) : null}
                  Create
                </Button>
              </div>
            </form>
          ) : (
            <Command>
              <CommandInput
                placeholder="Move to list…"
                value={search}
                onValueChange={setSearch}
              />
              <CommandList>
                <CommandEmpty>No matching lists.</CommandEmpty>
                <CommandGroup>
                  {lists.map((list) => {
                    const selected = value === list.name
                    return (
                      <CommandItem
                        key={list.name}
                        value={`${list.title} ${list.name}`}
                        onSelect={() => handleSelect(list.name)}
                      >
                        <CheckIcon
                          className={cn(
                            "size-3.5 shrink-0 text-primary",
                            selected ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {list.title}
                        </span>
                        <span
                          data-slot="command-shortcut"
                          className="ms-auto text-xs font-normal text-muted-foreground tabular-nums"
                        >
                          {list.open_count}
                        </span>
                      </CommandItem>
                    )
                  })}
                  <CommandItem
                    value="Not in a list none loose"
                    onSelect={() => handleSelect(null)}
                  >
                    <CheckIcon
                      className={cn(
                        "size-3.5 shrink-0 text-primary",
                        value === null ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      Not in a list
                    </span>
                    <span
                      data-slot="command-shortcut"
                      className="ms-auto text-xs font-normal text-muted-foreground tabular-nums"
                    >
                      {looseCount}
                    </span>
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
                <div className="p-1.5">
                  <button
                    type="button"
                    onClick={startCreate}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-primary transition-colors hover:bg-muted"
                  >
                    <PlusIcon className="size-4 shrink-0" />
                    <span>New list…</span>
                  </button>
                </div>
              </CommandList>
            </Command>
          )}
        </div>
      </TodoListPopoverContent>
    </Popover>
  )
}
