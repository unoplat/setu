import { Extension } from "@tiptap/react"
import { Document } from "@tiptap/extension-document"
import { HardBreak } from "@tiptap/extension-hard-break"
import { ListItem } from "@tiptap/extension-list"
import { Paragraph } from "@tiptap/extension-paragraph"
import { Text } from "@tiptap/extension-text"
import { TextStyle } from "@tiptap/extension-text-style"
import {
  Dropcursor,
  Gapcursor,
  Placeholder,
  TrailingNode,
} from "@tiptap/extensions"
import { Plugin } from "@tiptap/pm/state"
import { Blockquote } from "reactjs-tiptap-editor/blockquote"
import { Bold } from "reactjs-tiptap-editor/bold"
import { BulletList } from "reactjs-tiptap-editor/bulletlist"
import { Clear } from "reactjs-tiptap-editor/clear"
import { Code } from "reactjs-tiptap-editor/code"
import { Color } from "reactjs-tiptap-editor/color"
import {
  Column,
  ColumnNode,
  MultipleColumnNode,
} from "reactjs-tiptap-editor/column"
import { Details } from "reactjs-tiptap-editor/details"
import { Emoji } from "reactjs-tiptap-editor/emoji"
import { FontFamily } from "reactjs-tiptap-editor/fontfamily"
import { FontSize } from "reactjs-tiptap-editor/fontsize"
import { FormatPainter } from "reactjs-tiptap-editor/formatpainter"
import { Heading } from "reactjs-tiptap-editor/heading"
import { Highlight } from "reactjs-tiptap-editor/highlight"
import { History } from "reactjs-tiptap-editor/history"
import { HorizontalRule } from "reactjs-tiptap-editor/horizontalrule"
import { Image } from "reactjs-tiptap-editor/image"
import { Indent } from "reactjs-tiptap-editor/indent"
import { Italic } from "reactjs-tiptap-editor/italic"
import { LineHeight } from "reactjs-tiptap-editor/lineheight"
import { Link } from "reactjs-tiptap-editor/link"
import { MarkdownPaste } from "reactjs-tiptap-editor/markdownpaste"
import { MoreMark } from "reactjs-tiptap-editor/moremark"
import { OrderedList } from "reactjs-tiptap-editor/orderedlist"
import { SearchAndReplace } from "reactjs-tiptap-editor/searchandreplace"
import { SlashCommand } from "reactjs-tiptap-editor/slashcommand"
import { Strike } from "reactjs-tiptap-editor/strike"
import { Table } from "reactjs-tiptap-editor/table"
import { TaskList } from "reactjs-tiptap-editor/tasklist"
import { TextAlign } from "reactjs-tiptap-editor/textalign"
import { TextDirection } from "reactjs-tiptap-editor/textdirection"
import { TextUnderline } from "reactjs-tiptap-editor/textunderline"

import { markUnclaimedEnter } from "@/lib/commands/unclaimed-enter"

import {
  AlertBlockquote,
  Footnote,
  FootnoteReference,
  Footnotes,
  GitHubImage,
  GitHubKatex,
  GitHubTable,
  GitHubTaskList,
  InsUnderline,
  Kbd,
  MarkHighlight,
} from "./github-nodes"
import { MermaidCodeBlock } from "./mermaid-code-block"

/**
 * Which editor a record gets. Tasks sync with GitHub Issues, so they get only
 * what GitHub draws (`github`); every other record keeps the full set.
 */
export type EditorFlavour = "full" | "github"

// The description is saved as the editor's own HTML, which
// setu.api.project.create_project writes into ERPNext's `notes`. Frappe cleans
// that HTML on save, so every extension here writes tags, attributes and
// styles that the cleaning keeps (description-html.ts renames the few
// attributes it would not); description-extensions.test.ts covers the round
// trip. Left out of the playground's set: embeds whose tags Frappe strips
// (iframe, tweet, video), blocks that keep their text in an attribute, which
// Desk cannot show (callout, formula), and anything that needs an API key in
// the browser.

const DESCRIPTION_PLACEHOLDER =
  "Describe the goal, scope, and what done looks like. Press '/' for commands."

// Paragraphs keep the marker for the Issue title's overflow (setu.github.titles).
const TitleParagraph = Paragraph.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      githubTitleContinuation: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element) =>
          element.getAttribute("data-github-title-continuation") === "1"
            ? "1"
            : null,
        renderHTML: (attributes) =>
          attributes.githubTitleContinuation === "1"
            ? { "data-github-title-continuation": "1" }
            : {},
      },
    }
  },
})

// HardBreak binds Mod-Enter and Shift-Enter; keep only Shift-Enter so the
// record page's Save command gets ⌘↵.
// https://tiptap.dev/docs/editor/extensions/custom-extensions/extend-existing
const ShiftEnterHardBreak = HardBreak.extend({
  addKeyboardShortcuts() {
    return { "Shift-Enter": () => this.editor.commands.setHardBreak() }
  },
})

// Asked last, so it only sees a Mod+Enter no other extension used.
const UnclaimedEnter = Extension.create({
  name: "unclaimedEnter",
  priority: 1,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleKeyDown: (_view, event) => {
            markUnclaimedEnter(event)
            return false
          },
        },
      }),
    ]
  },
})

// Frappe rewrites every link's rel to this value, so write it that way.
const FrappeLink = Link.configure({
  HTMLAttributes: { rel: "noopener noreferrer" },
})

// Inserted through Envision's own dialog (components/editor-image). A new
// image is a data: address until the save stores it (setu.api.media), so
// those must parse too; the package's dialog is not rendered.
const DataImage = Image.configure({ allowBase64: true })

export const descriptionExtensions = [
  Document,
  TitleParagraph,
  Text,
  ShiftEnterHardBreak,
  ListItem,
  // The mark that colour, font family and font size write their styles on.
  TextStyle,
  Dropcursor,
  Gapcursor,
  // Keeps a paragraph after a trailing table or code block to click into.
  TrailingNode,
  Placeholder.configure({ placeholder: DESCRIPTION_PLACEHOLDER }),
  History,
  SearchAndReplace,
  Clear,
  FormatPainter,
  Heading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
  FontFamily,
  FontSize,
  Bold,
  Italic,
  TextUnderline,
  Strike,
  MoreMark,
  Code,
  Color,
  Highlight,
  TextAlign,
  Indent,
  LineHeight,
  TextDirection,
  BulletList,
  OrderedList,
  TaskList,
  Blockquote,
  HorizontalRule,
  // The package's code block, plus a drawn diagram for `mermaid` blocks.
  MermaidCodeBlock,
  Details,
  Column,
  // The package reads both column nodes back wrongly: it looks for a wrapper
  // class it never writes, and takes the counts as strings. Frappe also drops
  // `index`, so both numbers come from the markup itself.
  ColumnNode.extend({
    addAttributes() {
      return {
        index: {
          default: 0,
          parseHTML: (element) =>
            Array.from(element.parentElement?.children ?? []).indexOf(element),
        },
      }
    },
  }),
  MultipleColumnNode.extend({
    addAttributes() {
      return {
        cols: {
          default: 2,
          parseHTML: (element) => element.children.length,
        },
      }
    },
    parseHTML() {
      return [{ tag: "div.columns" }]
    },
  }),
  FrappeLink,
  DataImage,
  Table,
  Emoji,
  SlashCommand,
  MarkdownPaste,
  UnclaimedEnter,
]

/**
 * The Task editor: only what GitHub draws in an Issue, plus Mermaid (a
 * ```mermaid block GitHub draws too) and Excalidraw drawings (PNG images).
 * Each node writes the markup setu/github/convert.py reads and writes, so a
 * Task's description and comments carry over to GitHub as they are. Left
 * out, as GitHub strips them: colour, font family and size, line height,
 * indent, text alignment and direction, columns, the format painter, the
 * package's callout, Mermaid and Excalidraw nodes, and embeds.
 */
export const githubExtensions = [
  Document,
  TitleParagraph,
  Text,
  ShiftEnterHardBreak,
  ListItem,
  Dropcursor,
  Gapcursor,
  TrailingNode,
  Placeholder.configure({ placeholder: DESCRIPTION_PLACEHOLDER }),
  History,
  SearchAndReplace,
  Clear,
  Heading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
  Bold,
  Italic,
  InsUnderline,
  Strike,
  MoreMark,
  Code,
  MarkHighlight,
  Kbd,
  BulletList,
  OrderedList,
  GitHubTaskList,
  AlertBlockquote,
  HorizontalRule,
  // Code blocks, drawing `mermaid` diagrams and `math` formulas.
  MermaidCodeBlock,
  Details,
  GitHubKatex,
  FootnoteReference,
  Footnotes,
  Footnote,
  FrappeLink,
  GitHubImage,
  GitHubTable,
  Emoji,
  SlashCommand,
  MarkdownPaste,
  UnclaimedEnter,
]

export function extensionsFor(flavour: EditorFlavour) {
  return flavour === "github" ? githubExtensions : descriptionExtensions
}

// Shared by the component and its tests. `textDirection` is what registers the
// `dir` attribute that the direction control writes.
export const descriptionEditorOptions = {
  extensions: descriptionExtensions,
  textDirection: "auto",
} as const

// A record page's description field shows the "/" hint under the text
// itself, so its placeholder only says what to write. The same editor also
// fills the expanded layout, which has no hint, so there the placeholder
// names "/" again. It is read on every transaction, and changing layout
// focuses the editor, which is one.
export const descriptionFieldEditorOptions = {
  ...descriptionEditorOptions,
  extensions: [
    ...descriptionExtensions.filter(
      (extension) => extension.name !== "placeholder"
    ),
    Placeholder.configure({
      placeholder: ({ editor }) =>
        editor.view.dom.closest('[data-layout="expanded"]')
          ? DESCRIPTION_PLACEHOLDER
          : "Add a description: the goal, the scope, and what done looks like.",
    }),
  ],
}

// The Task editor writes no `dir`: GitHub has no text direction control.
export const githubEditorOptions = { extensions: githubExtensions } as const

const githubFieldEditorOptions = {
  extensions: [
    ...githubExtensions.filter((extension) => extension.name !== "placeholder"),
    ...descriptionFieldEditorOptions.extensions.filter(
      (extension) => extension.name === "placeholder"
    ),
  ],
}

/** A read-only editor's options for a saved document of this flavour. */
export function editorOptionsFor(flavour: EditorFlavour) {
  return flavour === "github" ? githubEditorOptions : descriptionEditorOptions
}

export function buildDescriptionEditorOptions({
  plain = false,
  placeholder,
  flavour = "full",
}: {
  plain?: boolean
  placeholder?: string
  flavour?: EditorFlavour
}) {
  const github = flavour === "github"
  if (!placeholder) {
    if (github) return plain ? githubFieldEditorOptions : githubEditorOptions
    return plain ? descriptionFieldEditorOptions : descriptionEditorOptions
  }
  return {
    ...(github ? githubEditorOptions : descriptionEditorOptions),
    extensions: [
      ...extensionsFor(flavour).filter(
        (extension) => extension.name !== "placeholder"
      ),
      Placeholder.configure({ placeholder }),
    ],
  }
}
