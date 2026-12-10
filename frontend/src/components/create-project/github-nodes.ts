import { TextSelection } from "@tiptap/pm/state"
import { isInTable, selectedRect } from "@tiptap/pm/tables"
// The package's Table is built on these; it registers them itself otherwise.
import { TableCell, TableHeader, TableRow } from "@tiptap/extension-table"
import { Mark, Node, mergeAttributes, type Editor } from "@tiptap/react"
import { Blockquote } from "reactjs-tiptap-editor/blockquote"
import { Highlight } from "reactjs-tiptap-editor/highlight"
import { Image, ImageBlock } from "reactjs-tiptap-editor/image"
import { Katex } from "reactjs-tiptap-editor/katex"
import { Table } from "reactjs-tiptap-editor/table"
import { TaskList } from "reactjs-tiptap-editor/tasklist"
import { TextUnderline } from "reactjs-tiptap-editor/textunderline"

// The Task editor's nodes and marks for what GitHub draws in an Issue that the
// package writes differently or not at all. Each one writes exactly the markup
// setu/github/convert.py writes for it when an Issue comes in (markdown_to_html)
// and reads when it goes out (html_to_markdown), so a Task's text survives the
// round trip to GitHub unchanged.

/** GitHub's alert kinds: `> [!NOTE]` and the rest (convert._ALERT_TYPES). */
export const ALERT_TYPES = [
  "note",
  "tip",
  "important",
  "warning",
  "caution",
] as const
export type AlertType = (typeof ALERT_TYPES)[number]

/** A table column's alignment, as GitHub's `:---:` delimiters write it. */
export const CELL_ALIGNS = ["left", "center", "right"] as const
export type CellAlign = (typeof CELL_ALIGNS)[number]

function oneOf<T extends string>(values: readonly T[], value: string | null) {
  const lower = value?.trim().toLowerCase() ?? ""
  return (values as readonly string[]).includes(lower) ? (lower as T) : null
}

/** GitHub's underline is `<ins>`; `<u>` (Desk, older Tasks) still reads as one. */
export const InsUnderline = TextUnderline.extend({
  parseHTML() {
    return [{ tag: "ins" }, ...(this.parent?.() ?? [])]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "ins",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ]
  },
})

// An image's height, `<img height="200">` (convert._raw_image and
// _to_editor_image). The package reads a block image's attributes from its
// wrapper `<div class="image">`, where there is no height.
const imageHeight = {
  default: null,
  parseHTML: (element: HTMLElement) => {
    const image = element.matches("img")
      ? element
      : element.querySelector("img")
    const height = image?.getAttribute("height") ?? ""
    return /^\d{1,5}$/.test(height) ? height : null
  },
  renderHTML: (attributes: Record<string, unknown>) =>
    attributes.height ? { height: attributes.height } : {},
}

const GitHubImageBlock = ImageBlock.extend({
  addAttributes() {
    return { ...this.parent?.(), height: imageHeight }
  },
})

/**
 * Images with GitHub's size attributes (width, height, align). New ones are
 * `data:` addresses until the save stores them (setu.api.media).
 */
export const GitHubImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), height: imageHeight }
  },
  addExtensions() {
    return [GitHubImageBlock.configure(this.options)]
  },
}).configure({ allowBase64: true })

/** One highlight, `<mark>`: GitHub shows no colours. */
export const MarkHighlight = Highlight.configure({ multicolor: false }).extend({
  // The package's shortcut applies its picked colour; toggle the one mark.
  addKeyboardShortcuts() {
    return { "Mod-Shift-h": () => this.editor.commands.toggleHighlight() }
  },
})

/** A keyboard key, `<kbd>`. */
export const Kbd = Mark.create({
  name: "kbd",
  parseHTML() {
    return [{ tag: "kbd" }]
  },
  renderHTML({ HTMLAttributes }) {
    return ["kbd", mergeAttributes(HTMLAttributes), 0]
  },
})

/**
 * A quote, or GitHub's alert: `<blockquote data-alert="note">`, which
 * convert writes for `> [!NOTE]` and reads back (convert._alert_kind).
 */
export const AlertBlockquote = Blockquote.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      alertType: {
        default: null,
        parseHTML: (element) =>
          oneOf(ALERT_TYPES, element.getAttribute("data-alert")),
        renderHTML: (attributes) =>
          attributes.alertType ? { "data-alert": attributes.alertType } : {},
      },
    }
  },
})

/**
 * Check lists GitHub draws: bulleted (`<ul data-type="taskList">`) or numbered
 * (`<ol data-type="taskList" start>`), and items holding any blocks, nested
 * lists included (convert._to_editor_list and _to_editor_task_item).
 */
export const GitHubTaskList = TaskList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ordered: {
        default: false,
        parseHTML: (element) => element.tagName === "OL",
        renderHTML: () => ({}),
      },
      start: {
        default: 1,
        parseHTML: (element) => {
          const start = Number.parseInt(element.getAttribute("start") ?? "", 10)
          return Number.isFinite(start) && start >= 0 ? start : 1
        },
        renderHTML: (attributes) =>
          attributes.ordered && attributes.start !== 1
            ? { start: attributes.start }
            : {},
      },
    }
  },
  parseHTML() {
    return [
      { tag: 'ul[data-type="taskList"]', priority: 51 },
      { tag: 'ol[data-type="taskList"]', priority: 51 },
    ]
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      node.attrs.ordered ? "ol" : "ul",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": this.name,
      }),
      0,
    ]
  },
}).configure({
  taskItem: { nested: true, HTMLAttributes: { class: "task-list-item" } },
})

// A column's alignment on each of its cells, `<td align="center">`, as GitHub
// writes it (convert._cell_align). Tiptap's own cell `align` writes a
// `style`, which GitHub strips; an older `style="text-align"` still reads.
const cellAlign = {
  default: null,
  parseHTML: (element: HTMLElement) =>
    oneOf(
      CELL_ALIGNS,
      element.getAttribute("align") || element.style.textAlign
    ),
  renderHTML: (attributes: Record<string, unknown>) =>
    attributes.align ? { align: attributes.align } : {},
}

const GitHubTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), align: cellAlign }
  },
})

const GitHubTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), align: cellAlign }
  },
})

/**
 * GitHub's tables: cells aligned by column, and no cell colours, column
 * widths or inline border style. The package's cell colour extension is not
 * registered.
 */
export const GitHubTable = Table.extend({
  addOptions() {
    return {
      ...this.parent!(),
      HTMLAttributes: {},
      resizable: false,
    }
  },
  addExtensions() {
    return [TableRow, GitHubTableHeader, GitHubTableCell]
  },
})

/**
 * Aligns every cell of the selected columns, as GitHub aligns a whole column.
 * `null` returns them to the default. False outside a table.
 */
export function alignTableColumns(editor: Editor, align: CellAlign | null) {
  const { state } = editor
  if (!isInTable(state)) return false
  const rect = selectedRect(state)
  const { tr } = state
  const done = new Set<number>()
  for (let row = 0; row < rect.map.height; row += 1) {
    for (let column = rect.left; column < rect.right; column += 1) {
      const position = rect.map.map[row * rect.map.width + column]
      if (done.has(position)) continue
      done.add(position)
      const cell = rect.table.nodeAt(position)
      if (!cell) continue
      tr.setNodeMarkup(rect.tableStart + position, undefined, {
        ...cell.attrs,
        align,
      })
    }
  }
  editor.view.dispatch(tr)
  editor.commands.focus()
  return true
}

/**
 * Inline math: the package's formula node, keeping its URI-encoded formula
 * under `data-rte-text` as convert does (_katex_tag, _katex_latex). GitHub has
 * no macros, so none are kept.
 */
export const GitHubKatex = Katex.extend({
  addAttributes() {
    return {
      text: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-rte-text") ??
          element.getAttribute("text") ??
          "",
        renderHTML: (attributes) => ({ "data-rte-text": attributes.text }),
      },
      macros: {
        default: "",
        parseHTML: () => "",
        renderHTML: () => ({}),
      },
    }
  },
})

/** A footnote reference, `<sup data-footnote-ref="1">1</sup>` (GitHub's `[^1]`). */
export const FootnoteReference = Node.create({
  name: "footnoteReference",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      label: {
        default: "1",
        parseHTML: (element) => element.getAttribute("data-footnote-ref"),
        renderHTML: () => ({}),
      },
    }
  },
  parseHTML() {
    // Before the superscript mark, which also reads <sup>.
    return [{ tag: "sup[data-footnote-ref]", priority: 60 }]
  },
  renderHTML({ node, HTMLAttributes }) {
    const label = String(node.attrs.label)
    return [
      "sup",
      mergeAttributes(HTMLAttributes, { "data-footnote-ref": label }),
      label,
    ]
  },
  renderText({ node }) {
    return `[${String(node.attrs.label)}]`
  },
})

/** The footnotes' definitions, `<section data-footnotes>` (GitHub's `[^1]: …`). */
export const Footnotes = Node.create({
  name: "footnotes",
  group: "block",
  content: "footnote+",
  isolating: true,
  parseHTML() {
    return [{ tag: "section[data-footnotes]" }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "section",
      mergeAttributes(HTMLAttributes, { "data-footnotes": "" }),
      0,
    ]
  },
})

/** One definition, `<div data-footnote="1">` holding its blocks. */
export const Footnote = Node.create({
  name: "footnote",
  content: "paragraph block*",
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      label: {
        default: "1",
        parseHTML: (element) => element.getAttribute("data-footnote"),
        renderHTML: () => ({}),
      },
    }
  },
  parseHTML() {
    return [{ tag: "div[data-footnote]", priority: 60 }]
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-footnote": String(node.attrs.label),
      }),
      0,
    ]
  },
})

/**
 * Inserts a reference with the next free number at the selection, and its
 * definition at the end of the footnotes (made if there are none), then puts
 * the cursor in the definition.
 */
export function insertFootnote(editor: Editor) {
  const used = new Set<string>()
  editor.state.doc.descendants((node) => {
    if (node.type.name === "footnoteReference" || node.type.name === "footnote")
      used.add(String(node.attrs.label))
  })
  let number = 1
  while (used.has(String(number))) number += 1
  const label = String(number)

  return editor
    .chain()
    .focus()
    .insertContent({ type: "footnoteReference", attrs: { label } })
    .command(({ tr, state }) => {
      const { schema } = state
      const definition = schema.nodes.footnote.create(
        { label },
        schema.nodes.paragraph.create()
      )
      // The end of the footnotes' content, or -1 when there are none yet.
      let sectionEnd = -1
      tr.doc.forEach((node, offset) => {
        if (node.type.name === "footnotes") {
          sectionEnd = offset + node.nodeSize - 1
        }
      })
      let start: number
      if (sectionEnd >= 0) {
        start = sectionEnd
        tr.insert(start, definition)
      } else {
        const end = tr.doc.content.size
        tr.insert(end, schema.nodes.footnotes.create(null, definition))
        start = end + 1
      }
      // Inside the definition's paragraph.
      tr.setSelection(TextSelection.create(tr.doc, start + 2))
      return true
    })
    .scrollIntoView()
    .run()
}
