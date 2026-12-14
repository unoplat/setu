import { EditorContent, useEditor } from "@tiptap/react"
import * as React from "react"
import { RichTextProvider } from "reactjs-tiptap-editor"
import { themeActions } from "reactjs-tiptap-editor/theme"
import "reactjs-tiptap-editor/style.css"

import { useTheme } from "@/components/theme-provider"
import { cn } from "@/lib/utils"

import { editorOptionsFor, type EditorFlavour } from "./description-extensions"
import { editorDescription } from "./description-html"

// A saved description (or a Task comment), shown as the editor shows it but read-only
// (`editable: false`, https://tiptap.dev/docs/editor/api/editor#editable).
// Parsing through the same extensions, rather than setting innerHTML, means
// only what the editor's schema knows reaches the page. No controls are
// mounted, so nothing inside the provider can change the document.

export default function DescriptionView({
  value,
  flavour = "full",
  label = "Description",
  layout = "document",
  className,
}: {
  value: string
  /** `github` for a Task's text (githubExtensions). */
  flavour?: EditorFlavour
  /** The document's accessible name. */
  label?: string
  /** `document` for a description; `comment-body` for a posted comment. */
  layout?: "document" | "comment-body"
  className?: string
}) {
  const { resolvedTheme } = useTheme()

  const editor = useEditor(
    {
      ...editorOptionsFor(flavour),
      content: editorDescription(value),
      editable: false,
      editorProps: { attributes: { "aria-label": label } },
    },
    // A different saved document (or flavour) is a different document.
    [value, flavour, label]
  )

  React.useEffect(() => {
    themeActions.setTheme(resolvedTheme === "dark" ? "dark" : "light")
  }, [resolvedTheme])

  if (!editor) return null

  return (
    <div
      className={cn(
        "envision-rte",
        layout === "document" && "-mx-2.5",
        className
      )}
      data-layout={layout}
    >
      <RichTextProvider editor={editor}>
        <EditorContent editor={editor} className="envision-rte-content" />
      </RichTextProvider>
    </div>
  )
}
