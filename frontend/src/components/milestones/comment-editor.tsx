import { EditorContent, useEditor, type Editor } from "@tiptap/react"
import * as React from "react"
import { RichTextProvider } from "reactjs-tiptap-editor"
import { RichTextBold } from "reactjs-tiptap-editor/bold"
import { RichTextBubbleKatex } from "reactjs-tiptap-editor/bubble/katex"
import { RichTextBubbleLink } from "reactjs-tiptap-editor/bubble/link"
import { RichTextBubbleText } from "reactjs-tiptap-editor/bubble/text"
import { RichTextCode } from "reactjs-tiptap-editor/code"
import { RichTextItalic } from "reactjs-tiptap-editor/italic"
import { RichTextLink } from "reactjs-tiptap-editor/link"
import { SlashCommandList } from "reactjs-tiptap-editor/slashcommand"
import { RichTextStrike } from "reactjs-tiptap-editor/strike"
import { RichTextUnderline } from "reactjs-tiptap-editor/textunderline"
import { themeActions } from "reactjs-tiptap-editor/theme"
import "reactjs-tiptap-editor/style.css"

import type { EditorFlavour } from "@/components/create-project/description-extensions"
import {
  editorDescription,
  replaceDocument,
  storedDescription,
} from "@/components/create-project/description-html"
import { GitHubMarkButtons } from "@/components/create-project/github-toolbar"
import {
  descriptionSlashCommands,
  githubSlashCommands,
} from "@/components/create-project/slash-commands"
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

function GitHubSelectionControls({ editor }: { editor: Editor }) {
  return (
    <>
      <RichTextBold />
      <RichTextItalic />
      <RichTextUnderline />
      <RichTextStrike />
      <RichTextCode />
      <GitHubMarkButtons editor={editor} />
      <RichTextLink />
    </>
  )
}

/** Lets the comment box be focused from outside, as Reply does. */
export interface CommentEditorHandle {
  focus: () => void
}

export default function CommentEditor({
  ref,
  initialContent = "",
  autoFocus = false,
  label = "Comment",
  placeholder,
  header,
  onChange,
  onFocusChange,
  publicImagesOnly = false,
  privateImagesOnly = false,
  project = null,
  flavour = "full",
}: {
  ref?: React.Ref<CommentEditorHandle>
  /** Saved comment HTML, read once on mount when editing an existing comment. */
  initialContent?: string
  /** Focus the editor at the end once mounted, as inline edit does. */
  autoFocus?: boolean
  /** Accessible name for the editor surface. */
  label?: string
  /** Placeholder shown while empty. */
  placeholder?: string
  /** The record's project, whose people "@" offers. */
  project?: string | null
  /** Shown inside the box above the text, as a reply's quote is. */
  header?: React.ReactNode
  /** The comment's HTML (or "" while empty), and whether it differs from `initialContent`. */
  onChange: (html: string, dirty: boolean) => void
  onFocusChange: (focused: boolean) => void
  /** Disallow private image uploads (GitHub-synced tasks and subtasks). */
  publicImagesOnly?: boolean
  privateImagesOnly?: boolean
  /**
   * `github` on Tasks: only what a GitHub comment draws.
   * Read once on mount.
   */
  flavour?: EditorFlavour
}) {
  const github = flavour === "github"
  const { resolvedTheme } = useTheme()
  const { call } = useFrappe()

  const [parsedInitial] = React.useState(() =>
    editorDescription(initialContent)
  )
  const [editorProps] = React.useState(() => ({
    attributes: { "aria-label": label },
  }))

  // Built once: the provider's `call` client outlives this editor, and a
  // record never changes project under an open comment box.
  const [extensions] = React.useState(() =>
    commentExtensions(
      (query) => searchMentions(call, query, project),
      placeholder,
      flavour
    )
  )

  const initialStored = React.useRef<string | null>(null)
  const editor = useEditor({
    extensions,
    content: parsedInitial,
    textDirection: "auto",
    editorProps,
    onCreate: ({ editor }) => {
      initialStored.current = storedDescription(editor)
    },
    onUpdate: ({ editor }) => {
      const next = storedDescription(editor)
      onChange(
        next,
        initialStored.current === null || next !== initialStored.current
      )
    },
    onFocus: () => onFocusChange(true),
    onBlur: () => onFocusChange(false),
  })

  // Focus at the end once mounted when opened for inline editing.
  const didAutoFocus = React.useRef(false)
  React.useEffect(() => {
    if (!editor || editor.isDestroyed || !autoFocus || didAutoFocus.current) {
      return
    }
    didAutoFocus.current = true
    const frame = requestAnimationFrame(() => {
      if (!editor.isDestroyed) editor.commands.focus("end")
    })
    return () => cancelAnimationFrame(frame)
  }, [editor, autoFocus])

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
    const current = storedDescription(editor)
    const next = makeDraftImagesPublic(current)
    if (next !== current) {
      replaceDocument(editor, editorDescription(next))
      latestOnChange.current(
        next,
        initialStored.current === null || next !== initialStored.current
      )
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
        <RichTextBubbleText
          buttonBubble={
            github ? (
              <GitHubSelectionControls editor={editor} />
            ) : (
              selectionControls
            )
          }
        />
        <RichTextBubbleLink />
        {github ? <RichTextBubbleKatex /> : null}
        <ExcalidrawImageBubble editor={editor} />
        <SlashCommandList
          commandList={github ? githubSlashCommands : descriptionSlashCommands}
        />
      </RichTextProvider>
      {/* "/image" and "/excalidraw": stored when the comment is posted. */}
      <EditorImageDialog
        editor={editor}
        publicOnly={publicImagesOnly}
        privateOnly={privateImagesOnly}
      />
      <EditorExcalidrawDialog
        editor={editor}
        publicOnly={publicImagesOnly}
        privateOnly={privateImagesOnly}
      />
    </div>
  )
}
