import { NodeSelection, TextSelection } from "@tiptap/pm/state"
import { useEditorState, type Editor } from "@tiptap/react"
import type { ReactNode } from "react"
import { RichTextBubbleCodeBlock } from "reactjs-tiptap-editor/bubble/codeblock"
import { RichTextBubbleColumns } from "reactjs-tiptap-editor/bubble/columns"
import { RichTextBubbleKatex } from "reactjs-tiptap-editor/bubble/katex"
import { RichTextBubbleLink } from "reactjs-tiptap-editor/bubble/link"
import { RichTextBubbleImage } from "reactjs-tiptap-editor/bubble/media"
import { RichTextBubbleTable } from "reactjs-tiptap-editor/bubble/table"
import { RichTextBubbleText } from "reactjs-tiptap-editor/bubble/text"

import { isExcalidrawImageSrc } from "./editor-excalidraw/excalidraw-file"
import { ExcalidrawImageBubble } from "./editor-excalidraw/excalidraw-image-bubble"
import { selectedImage } from "./editor-excalidraw/open-excalidraw-dialog"

// Merged cells have no Markdown; GitHub's tables are a plain grid.
const GITHUB_HIDDEN_TABLE_ACTIONS = ["mergeCells", "splitCells"]

// The package's menus independently claim the same selection. Prefer the
// selected content, then the innermost container around a caret or cell range.
function selectionMenu({ editor }: { editor: Editor }) {
  const { selection } = editor.state
  const image = selectedImage(editor)
  if (image) return isExcalidrawImageSrc(image.src) ? "drawing" : "image"
  if (editor.isActive("codeBlock")) return "codeBlock"
  if (editor.isActive("katex")) return "katex"
  if (editor.isActive("link")) return "link"
  if (selection instanceof TextSelection && !selection.empty) return "text"

  if (selection instanceof NodeSelection) {
    const name = selection.node.type.name
    if (name === "table" || name === "columns") return name
  }
  const { $from } = selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name
    if (name === "table" || name === "columns") return name
  }
  return null
}

export function EditorSelectionBubbles({
  editor,
  github,
  comment = false,
  children,
}: {
  editor: Editor
  github: boolean
  comment?: boolean
  children: ReactNode
}) {
  const menu = useEditorState({ editor, selector: selectionMenu })
  switch (menu) {
    case "drawing":
      return (
        <ExcalidrawImageBubble editor={editor} withImageActions={!comment} />
      )
    case "image":
      return comment ? null : <RichTextBubbleImage />
    case "codeBlock":
      return comment ? null : <RichTextBubbleCodeBlock />
    case "katex":
      return github ? <RichTextBubbleKatex /> : null
    case "link":
      return <RichTextBubbleLink />
    case "text":
      return <RichTextBubbleText buttonBubble={children} />
    case "table":
      return comment ? null : (
        <RichTextBubbleTable
          hiddenActions={github ? GITHUB_HIDDEN_TABLE_ACTIONS : undefined}
        />
      )
    case "columns":
      return comment || github ? null : <RichTextBubbleColumns />
    default:
      return null
  }
}
