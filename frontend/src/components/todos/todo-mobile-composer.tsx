import * as React from "react"
import type { FrappeError } from "frappe-react-sdk"
import {
  CalendarIcon,
  ChevronDownIcon,
  ListIcon,
  LoaderCircleIcon,
  Maximize2Icon,
  Minimize2Icon,
  PlusIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { EditorDoneButton } from "@/components/app-ui/editor-panel"
import {
  TodoDateChipButton,
  TodoFabButton,
} from "@/components/app-ui/todo-controls"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { frappeErrorMessage } from "@/lib/frappe-error"
import {
  firstLineOfHtml,
  formatCompactRange,
  plainTextToHtml,
  TODO_TITLE_MAX_LENGTH,
  useCreateTodo,
  type Todo,
  type TodoList,
} from "@/lib/todos"

import { TodoDateRangePicker } from "./todo-date-picker"
import { TodoListPicker } from "./todo-list-picker"

const DescriptionEditor = React.lazy(
  () => import("@/components/create-project/description-editor")
)

/**
 * Phone-only FAB and "New todo" bottom drawer.
 *
 * Includes a large title input, description input, a dates chip opening the
 * date range drawer, a full-editor toggle for rich-text descriptions, and an
 * Add action.
 */
export function TodoMobileComposer({
  open,
  onOpenChange,
  lists = [],
  looseCount = 0,
  defaultList = null,
  onOpenFab,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  lists?: readonly TodoList[]
  looseCount?: number
  /** Pre-selected list when opened from "+ Add a todo" inside a list section. */
  defaultList?: string | null
  /** Called when the floating + button is tapped (defaults to opening with no list). */
  onOpenFab?: () => void
  onCreated?: (todo: Todo) => void
}) {
  const createTodo = useCreateTodo()
  const [title, setTitle] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [richDescription, setRichDescription] = React.useState("")
  const [usingRichText, setUsingRichText] = React.useState(false)
  const [fullEditorOpen, setFullEditorOpen] = React.useState(false)
  const [startDate, setStartDate] = React.useState("")
  const [endDate, setEndDate] = React.useState("")
  const [listOverride, setListOverride] = React.useState<
    string | null | undefined
  >(undefined)
  const [submitting, setSubmitting] = React.useState(false)

  const titleRef = React.useRef<HTMLTextAreaElement>(null)
  const selectedList = listOverride === undefined ? defaultList : listOverride

  const selectedListObj = React.useMemo(
    () =>
      selectedList
        ? (lists.find((item) => item.name === selectedList) ?? null)
        : null,
    [lists, selectedList]
  )

  const hasDates = Boolean(endDate)
  const canSubmit = Boolean(title.trim()) && !submitting

  const dateChipLabel = React.useMemo(() => {
    if (!endDate) return "Dates"
    return formatCompactRange(startDate, endDate)
  }, [startDate, endDate])

  const richPreview = React.useMemo(
    () => (usingRichText ? firstLineOfHtml(richDescription) : ""),
    [usingRichText, richDescription]
  )

  function reset() {
    setTitle("")
    setDescription("")
    setRichDescription("")
    setUsingRichText(false)
    setFullEditorOpen(false)
    setStartDate("")
    setEndDate("")
    setListOverride(undefined)
  }

  function handleDrawerOpenChange(next: boolean) {
    if (!next) setListOverride(undefined)
    onOpenChange(next)
  }

  function openFullEditor() {
    if (!usingRichText) {
      setRichDescription(plainTextToHtml(description))
      setUsingRichText(true)
    }
    onOpenChange(false)
    setFullEditorOpen(true)
  }

  function closeFullEditor() {
    setFullEditorOpen(false)
    onOpenChange(true)
  }

  async function submit() {
    const trimmed = title.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    try {
      const html = usingRichText
        ? richDescription
        : plainTextToHtml(description)
      const created = await createTodo({
        title: trimmed,
        description: html,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        todo_list: selectedList ?? undefined,
      })
      reset()
      onOpenChange(false)
      onCreated?.(created)
    } catch (error) {
      toast.error("Couldn’t add todo", {
        description: frappeErrorMessage(error as FrappeError),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className="fixed end-4 bottom-above-tab-bar z-40 md:hidden">
        <Tooltip>
          <TooltipTrigger
            render={
              <TodoFabButton
                aria-label="New todo"
                onClick={() => {
                  if (onOpenFab) {
                    onOpenFab()
                  } else {
                    onOpenChange(true)
                  }
                }}
              />
            }
          >
            <PlusIcon />
          </TooltipTrigger>
          <TooltipContent side="left">New todo</TooltipContent>
        </Tooltip>
      </div>

      <Drawer open={open} onOpenChange={handleDrawerOpenChange} showSwipeHandle>
        <DrawerContent className="md:hidden">
          <form
            noValidate
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-2 pb-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <DrawerTitle className="shrink-0">New todo</DrawerTitle>
                <TodoListPicker
                  value={selectedList}
                  lists={lists}
                  looseCount={looseCount}
                  onChange={setListOverride}
                  title="Choose list"
                  trigger={
                    <TodoDateChipButton
                      active={Boolean(selectedListObj)}
                      size="xs"
                      className="max-w-44"
                    >
                      <ListIcon />
                      <span className="truncate">
                        {selectedListObj ? selectedListObj.title : "No list"}
                      </span>
                      <ChevronDownIcon className="size-3 opacity-70" />
                    </TodoDateChipButton>
                  }
                />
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

            <div className="flex flex-col gap-2 px-5 pt-1 pb-4">
              <textarea
                ref={titleRef}
                rows={1}
                autoFocus
                maxLength={TODO_TITLE_MAX_LENGTH}
                value={title}
                onChange={(event) =>
                  setTitle(event.target.value.replace(/\r?\n/g, " "))
                }
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    void submit()
                  }
                }}
                placeholder="Todo title"
                aria-label="Todo title"
                className="field-sizing-content w-full resize-none bg-transparent text-xl/7 font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
              />
              {usingRichText && richPreview ? (
                <button
                  type="button"
                  onClick={openFullEditor}
                  className="truncate text-start text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  {richPreview}
                </button>
              ) : (
                <textarea
                  rows={2}
                  value={description}
                  onChange={(event) => {
                    setUsingRichText(false)
                    setDescription(event.target.value)
                  }}
                  placeholder="Add a description"
                  aria-label="Todo description"
                  className="field-sizing-content max-h-28 w-full resize-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/80"
                />
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t px-5 py-3 pb-safe-bottom">
              <div className="flex items-center gap-2">
                <TodoDateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  onChange={({ start_date, end_date }) => {
                    setStartDate(start_date)
                    setEndDate(end_date)
                  }}
                  trigger={
                    <TodoDateChipButton active={hasDates} size="sm">
                      <CalendarIcon />
                      <span>{dateChipLabel}</span>
                    </TodoDateChipButton>
                  }
                />
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label="Full editor"
                        onClick={openFullEditor}
                      />
                    }
                  >
                    <Maximize2Icon />
                  </TooltipTrigger>
                  <TooltipContent>Full editor</TooltipContent>
                </Tooltip>
              </div>

              <Button type="submit" size="lg" disabled={!canSubmit}>
                {submitting ? (
                  <LoaderCircleIcon className="animate-spin" />
                ) : null}
                Add
              </Button>
            </div>
          </form>
        </DrawerContent>
      </Drawer>

      {fullEditorOpen ? (
        <section
          aria-label="Todo description"
          className="fixed inset-0 z-50 flex flex-col bg-background pt-safe-top pb-safe-bottom md:hidden"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="text-lg font-semibold tracking-tight">
                Todo description
              </h2>
              <p className="truncate text-xs text-muted-foreground">
                {title.trim() || "New todo"} · Private todo
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closeFullEditor}
            >
              <Minimize2Icon />
              Collapse
            </Button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col">
            <React.Suspense
              fallback={
                <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-8">
                  <Skeleton className="h-8 w-1/2" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-5 w-2/3" />
                </div>
              }
            >
              <DescriptionEditor
                value={richDescription}
                onChange={setRichDescription}
                expanded
                plain
                label="Todo description"
                privateImagesOnly
              />
            </React.Suspense>
          </div>

          <footer className="flex shrink-0 items-center justify-end border-t px-4 py-3">
            <EditorDoneButton onClick={closeFullEditor} />
          </footer>
        </section>
      ) : null}
    </>
  )
}
