import * as React from "react"
import { formatForDisplay } from "@tanstack/react-hotkeys"
import type { FrappeError } from "frappe-react-sdk"
import { CalendarIcon, LoaderCircleIcon, PlusIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  formatQuickAddDates,
  plainTextToHtml,
  useCreateTodo,
  type Todo,
} from "@/lib/todos"
import { cn } from "@/lib/utils"

import { TodoDateRangePicker } from "./todo-date-picker"

/**
 * Inline quick-add composer at the top of My todos.
 *
 * At rest it is a single row ("Add a todo, press Enter to save" + date chip).
 * Focusing expands it to include an optional description line, the date range
 * chip, "Esc to cancel", and the "Add todo" button with the Mod+Enter hint.
 */
export function TodoQuickAdd({
  onCreated,
}: {
  onCreated?: (todo: Todo) => void
}) {
  const createTodo = useCreateTodo()
  const [expanded, setExpanded] = React.useState(false)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [title, setTitle] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [startDate, setStartDate] = React.useState("")
  const [endDate, setEndDate] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  const containerRef = React.useRef<HTMLFormElement>(null)
  const titleRef = React.useRef<HTMLInputElement>(null)

  const modEnterHint = React.useMemo(() => formatForDisplay("Mod+Enter"), [])
  const hasDates = Boolean(endDate)
  const canSubmit = Boolean(title.trim()) && !submitting

  function reset() {
    setTitle("")
    setDescription("")
    setStartDate("")
    setEndDate("")
    setPickerOpen(false)
    setExpanded(false)
  }

  async function submit() {
    const trimmed = title.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    try {
      const created = await createTodo({
        title: trimmed,
        description: plainTextToHtml(description),
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      })
      setTitle("")
      setDescription("")
      setStartDate("")
      setEndDate("")
      setPickerOpen(false)
      onCreated?.(created)
      titleRef.current?.focus()
    } catch (error) {
      toast.error("Couldn’t add todo", {
        description: frappeErrorMessage(error as FrappeError),
      })
    } finally {
      setSubmitting(false)
    }
  }

  function handleBlur(event: React.FocusEvent<HTMLFormElement>) {
    if (pickerOpen) return
    const next = event.relatedTarget as Node | null
    if (next && containerRef.current?.contains(next)) return
    if (!title.trim() && !description.trim() && !startDate && !endDate) {
      setExpanded(false)
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape" && !pickerOpen) {
      event.preventDefault()
      reset()
      titleRef.current?.blur()
      return
    }
    if (
      event.key === "Enter" &&
      (event.metaKey || event.ctrlKey) &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      void submit()
    }
  }

  const dateChip = (
    <button
      type="button"
      onClick={() => setExpanded(true)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
        hasDates
          ? "border-primary/25 bg-primary/10 text-primary hover:bg-primary/15"
          : "border-transparent bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
      )}
    >
      <CalendarIcon className="size-3.5 shrink-0" />
      <span>{formatQuickAddDates(startDate, endDate)}</span>
    </button>
  )

  return (
    <form
      ref={containerRef}
      noValidate
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      className={cn(
        "rounded-xl border bg-background transition-colors",
        expanded
          ? "border-ring/60 p-3.5 ring-3 ring-ring/10"
          : "border-border px-3.5 py-2 hover:border-foreground/20"
      )}
    >
      <div className="flex items-center gap-3">
        {expanded ? (
          <span
            aria-hidden="true"
            className="size-4.5 shrink-0 rounded-full border border-muted-foreground/40"
          />
        ) : (
          <PlusIcon
            aria-hidden="true"
            className="size-4.5 shrink-0 text-muted-foreground"
          />
        )}
        <input
          ref={titleRef}
          type="text"
          value={title}
          onFocus={() => setExpanded(true)}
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
          placeholder="Add a todo, press Enter to save"
          aria-label="Add a todo"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        {expanded ? null : (
          <TodoDateRangePicker
            startDate={startDate}
            endDate={endDate}
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            onChange={({ start_date, end_date }) => {
              setStartDate(start_date)
              setEndDate(end_date)
            }}
            align="end"
            trigger={dateChip}
          />
        )}
      </div>

      {expanded ? (
        <div className="mt-2 flex flex-col gap-3 ps-7.5">
          <input
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Add a description"
            aria-label="Todo description"
            autoComplete="off"
            className="w-full bg-transparent text-compact text-foreground outline-none placeholder:text-muted-foreground/80"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <TodoDateRangePicker
              startDate={startDate}
              endDate={endDate}
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              onChange={({ start_date, end_date }) => {
                setStartDate(start_date)
                setEndDate(end_date)
              }}
              align="start"
              trigger={dateChip}
            />
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">
                Esc to cancel
              </span>
              <Button type="submit" size="sm" disabled={!canSubmit}>
                {submitting ? (
                  <LoaderCircleIcon className="animate-spin" />
                ) : null}
                Add todo
                <span className="text-xs font-normal opacity-75">
                  {modEnterHint}
                </span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </form>
  )
}
