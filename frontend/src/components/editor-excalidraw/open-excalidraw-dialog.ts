import type { Editor } from "@tiptap/react"

// Lets the toolbar button, "/" menu, and selected-image bubble open one
// editor's Excalidraw modal in either insert mode or edit mode.

export interface ExcalidrawEditTarget {
  pos: number
  src: string
}

// A range that merely includes an image belongs to the text toolbar.
export function selectedImage(editor: Editor): ExcalidrawEditTarget | null {
  const { $from, from, to, empty } = editor.state.selection
  if (empty || $from.textOffset) return null
  const node = $from.nodeAfter
  if (
    !node ||
    (node.type.name !== "image" && node.type.name !== "imageBlock") ||
    to !== from + node.nodeSize ||
    typeof node.attrs.src !== "string"
  ) {
    return null
  }
  return { pos: from, src: node.attrs.src }
}

type Opener = (target?: ExcalidrawEditTarget) => void

const openers = new WeakMap<Editor, Opener>()

export function registerExcalidrawDialog(editor: Editor, open: Opener) {
  openers.set(editor, open)
  return () => {
    if (openers.get(editor) === open) openers.delete(editor)
  }
}

export function openExcalidrawDialog(
  editor: Editor,
  target?: ExcalidrawEditTarget
) {
  openers.get(editor)?.(target)
}
