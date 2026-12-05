import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"
import { CornerDownLeftIcon, LoaderCircleIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useScope } from "@/lib/commands"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  TODO_LIST_TITLE_MAX_LENGTH,
  useCreateTodoList,
  useUpdateTodoList,
  type TodoList,
} from "@/lib/todos"

/**
 * Inline card for creating or editing a personal todo list on desktop.
 * Matches the Paper design: primary-bordered card with bold list name,
 * optional plain-text note, privacy hint, Cancel and Create/Save button.
 */
export function TodoListInlineForm({
  list,
  onSaved,
  onCancel,
}: {
  /** Provided when editing an existing list; omitted when creating a new list. */
  list?: TodoList
  onSaved?: (saved: TodoList) => void
  onCancel: () => void
}) {
  const isEditing = Boolean(list)
  const createTodoList = useCreateTodoList()
  const updateTodoList = useUpdateTodoList()

  const [title, setTitle] = React.useState(list?.title ?? "")
  const [notes, setNotes] = React.useState(list?.notes ?? "")
  const [submitting, setSubmitting] = React.useState(false)
  const [focused, setFocused] = React.useState(true)

  const formRef = React.useRef<HTMLFormElement>(null)
  const titleRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    titleRef.current?.focus()
  }, [])

  useScope("todo-list-form", focused)

  const canSubmit = Boolean(title.trim()) && !submitting

  async function submit() {
    const trimmedTitle = title.trim()
    if (!trimmedTitle || submitting) return
    setSubmitting(true)
    try {
      const saved = list
        ? await updateTodoList({
            name: list.name,
            title: trimmedTitle,
            notes: notes.trim(),
          })
        : await createTodoList({
            title: trimmedTitle,
            notes: notes.trim() || undefined,
          })
      onSaved?.(saved)
    } catch (error) {
      toast.error(isEditing ? "Couldn’t update list" : "Couldn’t create list", {
        description: frappeErrorMessage(error as FrappeError),
      })
    } finally {
      setSubmitting(false)
    }
  }

  function handleBlur(event: React.FocusEvent<HTMLFormElement>) {
    const next = event.relatedTarget as Node | null
    if (next && formRef.current?.contains(next)) return
    setFocused(false)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
      return
    }
    if (
      event.key === "Enter" &&
      (event.metaKey || event.ctrlKey) &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      event.stopPropagation()
      void submit()
    }
  }

  return (
    <form
      ref={formRef}
      noValidate
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      className="flex flex-col gap-2 rounded-xl border border-primary bg-background p-4 ring-3 ring-primary/10"
    >
      <input
        ref={titleRef}
        type="text"
        maxLength={TODO_LIST_TITLE_MAX_LENGTH}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault()
            void submit()
          }
        }}
        placeholder="List name"
        aria-label="List name"
        autoComplete="off"
        className="w-full bg-transparent text-lg/6 font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
      />
      <input
        type="text"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Add notes about this list (optional)"
        aria-label="List notes"
        autoComplete="off"
        className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/80"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-muted-foreground">
          Lists are private to you, like your todos.
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!canSubmit}>
            {submitting ? <LoaderCircleIcon className="animate-spin" /> : null}
            {isEditing ? "Save changes" : "Create list"}
            <CornerDownLeftIcon className="size-3.5 opacity-80" />
          </Button>
        </div>
      </div>
    </form>
  )
}

/**
 * Bottom drawer for creating or editing a personal todo list on phones.
 */
export function TodoListFormDrawer({
  open,
  onOpenChange,
  list,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Provided when editing an existing list; omitted when creating a new list. */
  list?: TodoList | null
  onSaved?: (saved: TodoList) => void
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className="md:hidden">
        {open ? (
          <TodoListFormDrawerBody
            key={list?.name ?? "new"}
            list={list}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DrawerContent>
    </Drawer>
  )
}

function TodoListFormDrawerBody({
  list,
  onClose,
  onSaved,
}: {
  list?: TodoList | null
  onClose: () => void
  onSaved?: (saved: TodoList) => void
}) {
  const isEditing = Boolean(list)
  const createTodoList = useCreateTodoList()
  const updateTodoList = useUpdateTodoList()

  const [title, setTitle] = React.useState(list?.title ?? "")
  const [notes, setNotes] = React.useState(list?.notes ?? "")
  const [submitting, setSubmitting] = React.useState(false)

  const canSubmit = Boolean(title.trim()) && !submitting

  async function submit() {
    const trimmedTitle = title.trim()
    if (!trimmedTitle || submitting) return
    setSubmitting(true)
    try {
      const saved = list
        ? await updateTodoList({
            name: list.name,
            title: trimmedTitle,
            notes: notes.trim(),
          })
        : await createTodoList({
            title: trimmedTitle,
            notes: notes.trim() || undefined,
          })
      onClose()
      onSaved?.(saved)
    } catch (error) {
      toast.error(isEditing ? "Couldn’t update list" : "Couldn’t create list", {
        description: frappeErrorMessage(error as FrappeError),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="flex shrink-0 items-center justify-between px-5 pt-2 pb-2">
        <DrawerTitle>{isEditing ? "Edit list" : "New list"}</DrawerTitle>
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

      <div className="flex flex-col gap-3 px-5 pt-1 pb-4">
        <input
          type="text"
          autoFocus
          maxLength={TODO_LIST_TITLE_MAX_LENGTH}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="List name"
          aria-label="List name"
          autoComplete="off"
          className="w-full bg-transparent text-xl/7 font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
        />
        <textarea
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Add notes about this list (optional)"
          aria-label="List notes"
          className="field-sizing-content max-h-28 w-full resize-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/80"
        />
        <p className="text-xs text-muted-foreground">
          Lists are private to you, like your todos.
        </p>
      </div>

      <div className="mt-auto border-t pt-2 pb-safe-bottom">
        <DrawerFooter>
          <Button
            type="submit"
            size="touch"
            className="w-full"
            disabled={!canSubmit}
          >
            {submitting ? <LoaderCircleIcon className="animate-spin" /> : null}
            {isEditing ? "Save changes" : "Create list"}
          </Button>
        </DrawerFooter>
      </div>
    </form>
  )
}
