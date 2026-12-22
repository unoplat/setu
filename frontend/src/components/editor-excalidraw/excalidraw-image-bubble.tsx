import type { Editor } from "@tiptap/react"
import { BubbleMenu } from "@tiptap/react/menus"
import { PencilIcon } from "lucide-react"
import { RichTextBubbleImage } from "reactjs-tiptap-editor/bubble/media"

import { isExcalidrawImageSrc } from "./excalidraw-file"
import { openExcalidrawDialog, selectedImage } from "./open-excalidraw-dialog"

function selectedDrawing(editor: Editor) {
  const image = selectedImage(editor)
  return image && isExcalidrawImageSrc(image.src) ? image : null
}

const BUBBLE_OPTIONS = {
  placement: "top" as const,
  offset: 8,
  flip: true,
}

export function ExcalidrawImageBubble({
  editor,
  withImageActions,
}: {
  editor: Editor
  withImageActions: boolean
}) {
  const edit = (
    <button
      type="button"
      className="envision-rte-bubble-btn"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const target = selectedDrawing(editor)
        if (target) openExcalidrawDialog(editor, target)
      }}
    >
      <PencilIcon className="size-3.5" aria-hidden />
      Edit drawing
    </button>
  )

  // One floating surface even when there isn't room above the image.
  if (withImageActions) return <RichTextBubbleImage>{edit}</RichTextBubbleImage>
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="ExcalidrawImageBubble"
      options={BUBBLE_OPTIONS}
      shouldShow={({ editor }) =>
        editor.isEditable && !!selectedDrawing(editor)
      }
    >
      <div className="envision-rte-bubble">{edit}</div>
    </BubbleMenu>
  )
}
