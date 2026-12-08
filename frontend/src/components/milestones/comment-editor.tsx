import { EditorContent, useEditor } from "@tiptap/react"
import * as React from "react"
import { RichTextProvider } from "reactjs-tiptap-editor"
import { RichTextBold } from "reactjs-tiptap-editor/bold"
import { RichTextBubbleLink } from "reactjs-tiptap-editor/bubble/link"
import { RichTextBubbleText } from "reactjs-tiptap-editor/bubble/text"
import { RichTextCode } from "reactjs-tiptap-editor/code"
import { RichTextItalic } from "reactjs-tiptap-editor/italic"
import { RichTextLink } from "reactjs-tiptap-editor/link"
import { SlashCommandList } from "reactjs-tiptap-editor/slashcommand"
import { RichTextStrike } from "reactjs-tiptap-editor/strike"
import { themeActions } from "reactjs-tiptap-editor/theme"
import "reactjs-tiptap-editor/style.css"

import { replaceDocument } from "@/components/create-project/description-html"
import { descriptionSlashCommands } from "@/components/create-project/slash-commands"
import { EditorExcalidrawDialog } from "@/components/editor-excalidraw/editor-excalidraw-dialog"
import { ExcalidrawImageBubble } from "@/components/editor-excalidraw/excalidraw-image-bubble"
import { EditorImageDialog } from "@/components/editor-image/editor-image-dialog"
import { makeDraftImagesPublic } from "@/components/editor-image/image-file"
import { useTheme } from "@/components/theme-provider"
import { useFrappe } from "@/lib/frappe-query"

import { commentExtensions, searchMentions } from "./comment-extensions"

// The comment box of 06d's Activity section: "Type / for formatting, @ to
// mention". The parent remounts it (a new `key`) to start an empty comment
// after one is posted, which also resets the undo history.

const selectionControls = (
  <>
    <RichTextBold />
    <RichTextItalic />
    <RichTextStrike />
    <RichTextCode />
    <RichTextLink />
  </>
)

const editorProps = {
  attributes: { "aria-label": "Comment" },
}

/** Lets the comment box be focused from outside, as Reply does. */
export interface CommentEditorHandle {
  focus: () => void
}

export default function CommentEditor({
  ref,
  header,
  onChange,
  onFocusChange,
  publicImagesOnly = false,
  project = null,
}: {
  ref?: React.Ref<CommentEditorHandle>
  /** The record's project, whose people "@" offers. */
  project?: string | null
  /** Shown inside the box above the text, as a reply's quote is. */
  header?: React.ReactNode
  /** The comment's HTML, or "" while it is empty. */
  onChange: (html: string) => void
  onFocusChange: (focused: boolean) => void
  /** Disallow private image uploads (GitHub-synced tasks and subtasks). */
  publicImagesOnly?: boolean
}) {
  const { resolvedTheme } = useTheme()
  const { call } = useFrappe()

  // Built once: the provider's `call` client outlives this editor, and a
  // record never changes project under an open comment box.
  const [extensions] = React.useState(() =>
    commentExtensions((query) => searchMentions(call, query, project))
  )

  const editor = useEditor({
    extensions,
    textDirection: "auto",
    editorProps,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
    onFocus: () => onFocusChange(true),
    onBlur: () => onFocusChange(false),
  })

  // If the task becomes public-images-only while an unsaved private draft
  // image is in the comment box, flip it to public so posting succeeds.
  const latestOnChange = React.useRef(onChange)
  React.useEffect(() => {
    latestOnChange.current = onChange
  })
  React.useEffect(() => {
    if (!editor || editor.isDestroyed || !publicImagesOnly || editor.isEmpty) {
      return
    }
    const current = editor.getHTML()
    const next = makeDraftImagesPublic(current)
    if (next !== current) {
      replaceDocument(editor, next)
      latestOnChange.current(next)
    }
  }, [editor, publicImagesOnly])

  React.useEffect(() => {
    themeActions.setTheme(resolvedTheme === "dark" ? "dark" : "light")
  }, [resolvedTheme])

  // Leaving the page while the box has focus never fires `onBlur`.
  React.useEffect(() => () => onFocusChange(false), [onFocusChange])

  React.useImperativeHandle(
    ref,
    () => ({ focus: () => editor?.commands.focus("end") }),
    [editor]
  )

  if (!editor) return null

  return (
    <div
      className="envision-rte rounded-lg border border-input bg-card transition-[color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
      data-layout="comment"
    >
      {header}
      <RichTextProvider editor={editor}>
        <EditorContent editor={editor} className="envision-rte-content" />
        <RichTextBubbleText buttonBubble={selectionControls} />
        <RichTextBubbleLink />
        <ExcalidrawImageBubble editor={editor} />
        <SlashCommandList commandList={descriptionSlashCommands} />
      </RichTextProvider>
      {/* "/image" and "/excalidraw": stored when the comment is posted. */}
      <EditorImageDialog editor={editor} publicOnly={publicImagesOnly} />
      <EditorExcalidrawDialog editor={editor} publicOnly={publicImagesOnly} />
    </div>
  )
}
