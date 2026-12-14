import { useEditorState, type Editor } from "@tiptap/react"
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  HighlighterIcon,
  KeyboardIcon,
} from "lucide-react"
import type * as React from "react"

import { Button } from "@/components/ui/button"

import { alignTableColumns, CELL_ALIGNS, type CellAlign } from "./github-nodes"

// Controls for the Task editor's GitHub marks and table columns, which the
// package has no single-colour or GitHub-shaped control for: its highlight
// control picks colours GitHub drops, and its table controls set cell colours.

function ToggleButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    // 32px, as the package's own toolbar buttons are.
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="icon-sm"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      // Keep the selection in the document.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/** Highlight (`<mark>`) and keyboard key (`<kbd>`). */
export function GitHubMarkButtons({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      highlight: current.isActive("highlight"),
      kbd: current.isActive("kbd"),
      editable: current.isEditable,
    }),
  })
  return (
    <>
      <ToggleButton
        label="Highlight"
        active={state.highlight}
        disabled={!state.editable}
        onClick={() => editor.chain().focus().toggleHighlight().run()}
      >
        <HighlighterIcon />
      </ToggleButton>
      <ToggleButton
        label="Keyboard key"
        active={state.kbd}
        disabled={!state.editable}
        onClick={() => editor.chain().focus().toggleMark("kbd").run()}
      >
        <KeyboardIcon />
      </ToggleButton>
    </>
  )
}

const ALIGN_CONTROLS: Record<
  CellAlign,
  { label: string; icon: React.ReactNode }
> = {
  left: { label: "Align column left", icon: <AlignLeftIcon /> },
  center: { label: "Align column center", icon: <AlignCenterIcon /> },
  right: { label: "Align column right", icon: <AlignRightIcon /> },
}

/**
 * A table column's alignment, GitHub's `:---`, `:---:` and `---:`. Pressing
 * the current one returns the column to the default.
 */
export function TableColumnAlignButtons({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      inTable: current.isEditable && current.isActive("table"),
      align: (current.getAttributes("tableCell").align ??
        current.getAttributes("tableHeader").align ??
        null) as CellAlign | null,
    }),
  })
  return (
    <>
      {CELL_ALIGNS.map((align) => (
        <ToggleButton
          key={align}
          label={ALIGN_CONTROLS[align].label}
          active={state.inTable && state.align === align}
          disabled={!state.inTable}
          onClick={() =>
            alignTableColumns(editor, state.align === align ? null : align)
          }
        >
          {ALIGN_CONTROLS[align].icon}
        </ToggleButton>
      ))}
    </>
  )
}
