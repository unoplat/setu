import * as React from "react"
import { useSelector } from "@tanstack/react-form"
import { useBlocker } from "@tanstack/react-router"
import type { FrappeError } from "frappe-react-sdk"
import { PaperclipIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import {
  CreateSheetContent,
  EditorCollapseButton,
  EditorExpandButton,
  EditorDoneButton,
  PanelTitle,
} from "@/components/app-ui/editor-panel"
import { HotkeyText } from "@/components/hotkey-hint"
import { UnsavedEditsDialog } from "@/components/record-detail"
import { TagsCombobox } from "@/components/tasks/tags-combobox"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import { Sheet } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { bindingKey, getBinding, useCommand, useScope } from "@/lib/commands"
import { useAppForm, submitOnce } from "@/lib/form"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useFrappe, useFrappePost, useInvalidate } from "@/lib/frappe-query"
import {
  categories,
  messageApi,
  useNotifiable,
  useRefreshBoard,
  type MessageDetail,
  type Category,
} from "@/lib/messages"
import { queryKeys } from "@/lib/query-keys"
import { cn } from "@/lib/utils"
import {
  hasDraft,
  notifyMode,
  readDraft,
  storeDraft,
  type Draft,
} from "./draft"
import { NotifyPicker } from "./notify-picker"

const DescriptionEditor = React.lazy(
  () => import("@/components/create-project/description-editor")
)

type Props = {
  project: string
  projectName: string
  onClose: () => void
  onSaved: (message: MessageDetail, count: number) => void
} & (
  | { message: MessageDetail; draftKey?: never }
  | { message?: never; draftKey: string }
)

export function MessageComposer({
  project,
  projectName,
  message,
  draftKey,
  onClose,
  onSaved,
}: Props) {
  const [initial] = React.useState<Draft>(
    () =>
      (draftKey && readDraft(draftKey)) || {
        title: message?.title ?? "",
        content: message?.content ?? "",
        tags: message?.tags ?? [],
        category: message?.category ?? "",
        users: [],
        mode: null,
      }
  )
  const [expanded, setExpanded] = React.useState(false)
  const [files, setFiles] = React.useState<File[]>([])
  const [removed, setRemoved] = React.useState<string[]>([])
  const [invalid, setInvalid] = React.useState(false)
  const [storageFailed, setStorageFailed] = React.useState(false)
  const [error, setError] = React.useState("")
  const titleRef = React.useRef<HTMLInputElement>(null)
  const editorRef = React.useRef<HTMLDivElement>(null)
  const upload = React.useRef<HTMLInputElement>(null)
  const { file, db } = useFrappe()
  const save = useFrappePost<{
    message: MessageDetail & { notified_count?: number }
  }>(messageApi + (message ? "update_message" : "create_message"))
  const refresh = useRefreshBoard()
  const invalidate = useInvalidate()
  const recipients = useNotifiable(project, "", !message)
  const count = recipients.data?.message.total_count
  const finished = React.useRef(false)
  const form = useAppForm({
    defaultValues: initial,
    onSubmit: async ({ value }) => {
      setInvalid(true)
      setError("")
      if (!value.title.trim()) {
        requestAnimationFrame(() => titleRef.current?.focus())
        return
      }
      if (!hasContent(value.content)) {
        requestAnimationFrame(() =>
          editorRef.current?.querySelector<HTMLElement>(".ProseMirror")?.focus()
        )
        return
      }
      const mode = notifyMode(value, count)
      if (!message && mode === "selected" && !value.users.length) {
        setError("Choose at least one person to notify or select No one.")
        return
      }
      if (
        !message &&
        count === undefined &&
        (mode === "all" || (!value.mode && value.category === "Announcement"))
      ) {
        setError(
          "Could not check the audience. Retry or explicitly choose No one."
        )
        void recipients.refetch()
        return
      }
      try {
        const { title, content, tags, category } = value
        const { message: result } = await save.call(
          message
            ? {
                name: message.name,
                title:
                  title.trim() !== initial.title ? title.trim() : undefined,
                content: content !== initial.content ? content : undefined,
                tags: tags !== initial.tags ? tags : undefined,
                category: category !== initial.category ? category : undefined,
              }
            : {
                project,
                title: title.trim(),
                content,
                tags,
                category,
                notify_mode: mode,
                notify_users: mode === "selected" ? value.users : undefined,
              }
        )
        // Once the post exists, retrying submit would duplicate it and re-notify.
        finished.current = true
        if (draftKey) storeDraft(draftKey)
        const failures: string[] = []
        for (const item of files) {
          try {
            await file.uploadFile(item, {
              doctype: "Board Message",
              docname: result.name,
              isPrivate: true,
            })
          } catch {
            failures.push(item.name)
          }
        }
        for (const id of removed) {
          try {
            await db.deleteDoc("File", id)
          } catch {
            failures.push(
              message?.attachments.find((a) => a.name === id)?.file_name ?? id
            )
          }
        }
        refresh(project, result.name)
        void invalidate(queryKeys.tags.list)
        void invalidate(queryKeys.search.all)
        if (failures.length)
          toast.error("Message saved, but some files didn’t change", {
            description: failures.join(", ") + ". Open Edit to retry.",
          })
        if (blocker.status === "blocked") blocker.proceed()
        onSaved(result, result.notified_count ?? 0)
      } catch (e) {
        setError(frappeErrorMessage(e as FrappeError))
      }
    },
  })
  const values = useSelector(form.store, (s) => s.values)
  const submitting = useSelector(form.store, (s) => s.isSubmitting)
  const dirty =
    useSelector(form.store, (s) => s.isDirty) ||
    !!files.length ||
    !!removed.length
  const blocker = useBlocker({
    shouldBlockFn: () => !!message && dirty && !finished.current,
    enableBeforeUnload: () =>
      !finished.current &&
      (submitting || (!!message && dirty) || files.length > 0),
    withResolver: true,
  })
  useScope("confirm", blocker.status === "blocked")
  React.useEffect(() => {
    if (!draftKey) return
    const timer = setTimeout(() => {
      if (!finished.current) setStorageFailed(!storeDraft(draftKey, values))
    }, 500)
    return () => clearTimeout(timer)
  }, [draftKey, values])
  React.useEffect(() => {
    if (!draftKey) return
    const flush = () => {
      if (!finished.current) storeDraft(draftKey, form.state.values)
    }
    window.addEventListener("pagehide", flush)
    return () => {
      window.removeEventListener("pagehide", flush)
      flush()
    }
  }, [form, draftKey])
  function close(discard = false) {
    if (submitting) return
    if (expanded) {
      setExpanded(false)
      return
    }
    if (draftKey) {
      if (
        !storeDraft(draftKey, discard ? undefined : form.state.values) &&
        !discard
      ) {
        setStorageFailed(true)
        return
      }
      finished.current = true
      if (files.length && !discard)
        toast.info(
          "Files aren’t saved in drafts. Add them again before posting."
        )
    }
    onClose()
  }
  const toggle = message ? "message.toggleBody" : "createMessage.toggleBody"
  const submit = message ? "message.save" : "createMessage.submit"
  const cancel = message ? "message.back" : "createMessage.collapseBody"
  useScope("create-message", !message)
  useCommand(toggle, () => setExpanded(!expanded), { enabled: !submitting })
  useCommand(submit, () => void submitOnce(form), {
    enabled: !expanded && !submitting,
  })
  useCommand(
    cancel,
    (event) => {
      if (event.key === "Escape" && popup.current) return
      close()
    },
    { enabled: !submitting }
  )
  const popup = React.useRef(false)
  React.useEffect(() => {
    function remember(e: KeyboardEvent) {
      if (e.key === "Escape")
        popup.current = !!document.querySelector("[data-richtext-portal]")
    }
    window.addEventListener("keydown", remember, true)
    return () => window.removeEventListener("keydown", remember, true)
  }, [])
  const invalidContent = invalid && !hasContent(values.content)
  const panel = (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-col gap-5 text-sm",
        !message && "flex-1",
        expanded && "gap-0 max-md:pt-safe-top max-md:pb-safe-bottom",
        expanded && message && "fixed inset-0 z-50 bg-background"
      )}
      onKeyDownCapture={(e) => {
        if (
          message &&
          e.key === "Escape" &&
          (expanded ||
            (e.target instanceof Element &&
              e.target.closest(".ProseMirror"))) &&
          !popup.current &&
          bindingKey(getBinding(cancel)) === "Escape"
        ) {
          e.preventDefault()
          e.stopPropagation()
          close()
        }
      }}
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-between gap-2",
          expanded &&
            "gap-4 border-b px-8 py-6 max-md:gap-3 max-md:px-4 max-md:py-3.5"
        )}
      >
        <div className="flex min-w-0 flex-col gap-1.5 max-md:gap-0.5">
          {message ? (
            <h2 className="text-2xl font-semibold tracking-tight">
              Edit message
            </h2>
          ) : (
            <PanelTitle surface="sheet">New message</PanelTitle>
          )}
          {expanded && (
            <p className="truncate text-sm text-muted-foreground">
              {values.title.trim() || "Untitled message"}
            </p>
          )}
        </div>
        {expanded ? (
          <EditorCollapseButton
            command={toggle}
            onClick={() => setExpanded(false)}
            className="shrink-0"
          />
        ) : (
          !message && (
            <Button
              variant="ghost"
              size="icon-touch"
              aria-label="Close and keep draft"
              disabled={submitting}
              onClick={() => close()}
            >
              <XIcon />
            </Button>
          )
        )}
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-col gap-5",
          !message && "min-h-0 flex-1 overflow-y-auto",
          // The editor fills the surface edge to edge and scrolls itself.
          expanded && "min-h-0 flex-1 gap-0 overflow-hidden"
        )}
        inert={submitting}
      >
        <div className={cn("flex flex-col gap-4", expanded && "hidden")}>
          {!message && (
            <p className="text-muted-foreground">
              Share a message with the {projectName} team.
            </p>
          )}
          <label className="flex flex-col gap-2 font-medium">
            Title *
            <Input
              ref={titleRef}
              autoFocus
              aria-required
              aria-invalid={invalid && !values.title.trim()}
              value={values.title}
              className="h-11 rounded-lg"
              onChange={(e) => form.setFieldValue("title", e.target.value)}
            />
            {invalid && !values.title.trim() && (
              <span role="alert" className="text-destructive">
                Enter a title.
              </span>
            )}
          </label>
          <div className="flex flex-col gap-2">
            <span className="font-medium">
              Category{" "}
              <span className="text-xs font-normal text-muted-foreground">
                Optional
              </span>
            </span>
            <Select
              value={values.category}
              onValueChange={(v: Category | null) =>
                form.setFieldValue("category", v ?? "")
              }
            >
              <SelectTrigger
                aria-label="Category"
                className="w-full rounded-lg data-[size=default]:h-11"
              >
                {values.category || "None"}
              </SelectTrigger>
              <SelectContent>
                {(["", ...categories] as const).map((c) => (
                  <SelectItem key={c} value={c} className="max-md:min-h-11">
                    {c || "None"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div
          ref={editorRef}
          role="group"
          aria-label="Message"
          aria-invalid={invalidContent}
          className={cn(
            "flex min-w-0 flex-col gap-2",
            expanded && "min-h-0 flex-1 gap-0"
          )}
        >
          {expanded ? null : (
            <div className="flex items-center justify-between font-medium">
              Message *
              <EditorExpandButton
                command={toggle}
                onClick={() => setExpanded(true)}
                className="max-md:h-11"
              />
            </div>
          )}
          <React.Suspense
            fallback={
              expanded ? (
                <div className="flex min-h-0 flex-1 flex-col gap-4 px-12 py-10">
                  <Skeleton className="h-8 w-1/3" />
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-5 w-1/2" />
                </div>
              ) : (
                <Skeleton className="h-48" />
              )
            }
          >
            <DescriptionEditor
              value={values.content}
              label="Message"
              placeholder="Write your message… Press '/' for commands."
              expanded={expanded}
              privateImagesOnly
              onChange={(html) => form.setFieldValue("content", html)}
            />
          </React.Suspense>
          {invalidContent && (
            <p
              role="alert"
              className={cn(
                "text-destructive",
                expanded && "shrink-0 px-8 py-3 max-md:px-4"
              )}
            >
              Write a message or add an image.
            </p>
          )}
        </div>
        <div className={cn("flex flex-col gap-4 pb-2", expanded && "hidden")}>
          {!message && (
            <NotifyPicker
              project={project}
              count={count}
              people={recipients.data?.message.users ?? []}
              mode={notifyMode(values, count)}
              users={values.users}
              onUsers={(ids) => form.setFieldValue("users", ids)}
              onMode={(mode) => form.setFieldValue("mode", mode)}
            />
          )}
          <div className="flex flex-col gap-2">
            <label htmlFor="message-tags" className="font-medium">
              Tags
            </label>
            <TagsCombobox
              id="message-tags"
              value={values.tags}
              onChange={(tags) => form.setFieldValue("tags", tags)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {message?.attachments.map((item) => (
              <Button
                key={item.name}
                variant="secondary"
                className="max-w-full"
                onClick={() =>
                  setRemoved(
                    removed.includes(item.name)
                      ? removed.filter((id) => id !== item.name)
                      : [...removed, item.name]
                  )
                }
              >
                <span className="truncate">{item.file_name}</span>
                {removed.includes(item.name) ? (
                  "Undo removal"
                ) : (
                  <>
                    <XIcon />
                    <span className="sr-only">Remove</span>
                  </>
                )}
              </Button>
            ))}
            {files.map((item, index) => (
              <Button
                key={index}
                className="max-w-full"
                variant="secondary"
                onClick={() => setFiles(files.filter((_, i) => i !== index))}
              >
                <span className="truncate">{item.name}</span>
                <XIcon />
                <span className="sr-only">Remove</span>
              </Button>
            ))}
            <input
              ref={upload}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                setFiles([...files, ...Array.from(e.target.files ?? [])])
                e.target.value = ""
              }}
            />
            <Button
              variant="ghost"
              className="max-md:h-11"
              onClick={() => upload.current?.click()}
            >
              <PaperclipIcon />
              Add file
            </Button>
          </div>
          {draftKey && files.length > 0 && (
            <p>Files won’t survive closing or reloading this draft.</p>
          )}
          {draftKey && hasDraft(values) && (
            <div className="flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
              {storageFailed ? (
                <span role="alert">
                  Draft storage is full or unavailable. Keep this panel open or
                  post now.
                </span>
              ) : (
                "Local draft on this device"
              )}
              <Button variant="ghost" onClick={() => close(true)}>
                Discard draft
              </Button>
            </div>
          )}
        </div>
      </div>
      {error && !expanded && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <footer
        className={cn(
          "flex shrink-0 items-center justify-end gap-2 border-t pt-4",
          expanded && "gap-4 px-8 py-5 max-md:px-4 max-md:py-3"
        )}
      >
        <span className="me-auto text-xs text-muted-foreground max-md:hidden">
          {expanded ? (
            <>
              <HotkeyText command={cancel} /> to return to the form ·{" "}
              {message
                ? "Your changes aren’t saved yet"
                : "Your message isn’t posted yet"}
            </>
          ) : message ? (
            "Edits won’t notify followers."
          ) : (
            <>
              <HotkeyText command={submit} /> to post ·{" "}
              <HotkeyText command={cancel} /> keeps a draft
            </>
          )}
        </span>
        {expanded ? (
          <EditorDoneButton onClick={() => setExpanded(false)} />
        ) : (
          <>
            <Button
              variant="outline"
              className="max-md:h-11"
              disabled={submitting}
              onClick={() => close()}
            >
              Cancel
            </Button>
            <Button
              className="max-md:h-11"
              disabled={submitting}
              onClick={() => void submitOnce(form)}
            >
              {message
                ? submitting
                  ? "Saving…"
                  : "Save changes"
                : submitting
                  ? "Posting…"
                  : "Post message"}
            </Button>
          </>
        )}
      </footer>
    </div>
  )
  if (message)
    return (
      <>
        {panel}
        <UnsavedEditsDialog
          record={message.title}
          reason={error || null}
          saving={submitting}
          description
          leaving={
            blocker.status === "blocked"
              ? {
                  stay: blocker.reset,
                  discard: blocker.proceed,
                  retry: () => submitOnce(form),
                }
              : null
          }
        />
      </>
    )
  return (
    <Sheet
      open
      onOpenChange={(open, details) => {
        if (open) return
        details.cancel()
        if (
          details.reason === "escape-key" &&
          (popup.current || bindingKey(getBinding(cancel)) !== "Escape")
        )
          return
        if (
          details.event.target instanceof Element &&
          details.event.target.closest("[data-richtext-portal]")
        )
          return
        close()
      }}
    >
      <CreateSheetContent
        expanded={expanded}
        initialFocus={titleRef}
        className={cn(
          "max-md:data-[side=right]:h-dvh max-md:data-[side=right]:max-w-full max-md:data-[side=right]:rounded-none",
          !expanded && "max-md:p-4"
        )}
      >
        {panel}
      </CreateSheetContent>
    </Sheet>
  )
}

function hasContent(html: string) {
  const body = new DOMParser().parseFromString(html, "text/html").body
  return (
    !!body.textContent.trim() ||
    !!body.querySelector("img,video,audio,iframe,svg")
  )
}
