import type { Node as ProseMirrorNode } from "@tiptap/pm/model"
import type { NodeView } from "@tiptap/pm/view"
import { CodeBlock } from "reactjs-tiptap-editor/codeblock"
import "katex/dist/katex.min.css"

// A Mermaid diagram is a code block whose language is `mermaid`, saved as
// <pre><code class="language-mermaid">. That is the markup GitHub Issues draw
// as a diagram (```mermaid), and setu.github.convert already carries code
// blocks and their language both ways, so diagrams stay code on both sides.
// The diagram itself is only drawn here, under the code, in the browser.
//
// The package's own Mermaid extension is not used: it saves an SVG picture and
// keeps the code in the picture's alt text, which GitHub cannot edit as code
// and setu.api.media does not accept.
//
// A `math` code block is GitHub's block formula (```math, which
// setu.github.convert also writes for $$…$$); it is drawn the same way, with
// KaTeX.

export const MERMAID_LANGUAGE = "mermaid"
export const MATH_LANGUAGE = "math"

export const DEFAULT_MERMAID_CODE = "graph TD\n  A[Start] --> B[Done]"

const RENDER_DELAY_MS = 300

type Mermaid = typeof import("mermaid").default

let mermaidLoad: Promise<Mermaid> | null = null
let renderCount = 0

// mermaid is large; it loads the first time a diagram is shown.
function loadMermaid(): Promise<Mermaid> {
  mermaidLoad ??= import("mermaid").then(({ default: mermaid }) => mermaid)
  return mermaidLoad
}

type Katex = typeof import("katex").default

let katexLoad: Promise<Katex> | null = null

function loadKatex(): Promise<Katex> {
  katexLoad ??= import("katex").then(({ default: katex }) => katex)
  return katexLoad
}

/** What a code block draws under its code, by its language. */
type PreviewKind = "mermaid" | "math"

function previewKind(language: unknown): PreviewKind | null {
  if (typeof language !== "string") return null
  // An Issue can name it ```Mermaid; the class keeps that case.
  const lower = language.toLowerCase()
  if (lower === MERMAID_LANGUAGE) return "mermaid"
  if (lower === MATH_LANGUAGE) return "math"
  return null
}

function isDarkTheme() {
  return document.documentElement.classList.contains("dark")
}

// Diagrams are drawn in the theme's colours, so a theme change (the `dark`
// class on <html>, set by theme-provider) redraws every diagram on the page.
const mermaidViews = new Set<CodeBlockView>()
let themeObserver: MutationObserver | null = null
let observedDark = false

function watchTheme(view: CodeBlockView) {
  mermaidViews.add(view)
  if (themeObserver) return
  observedDark = isDarkTheme()
  themeObserver = new MutationObserver(() => {
    const dark = isDarkTheme()
    if (dark === observedDark) return
    observedDark = dark
    for (const each of mermaidViews) each.redraw()
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  })
}

function unwatchTheme(view: CodeBlockView) {
  mermaidViews.delete(view)
  if (mermaidViews.size > 0 || !themeObserver) return
  themeObserver.disconnect()
  themeObserver = null
}

/** The diagram's SVG, or null when the code is not a valid diagram. */
async function renderDiagram(code: string): Promise<string | null> {
  const mermaid = await loadMermaid()
  // `strict` sanitises labels and turns off click handlers in the diagram.
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: isDarkTheme() ? "dark" : "default",
  })
  if (!(await mermaid.parse(code, { suppressErrors: true }))) return null
  renderCount += 1
  const { svg } = await mermaid.render(`envision-mermaid-${renderCount}`, code)
  return svg
}

/** The formula's HTML, or null when it is not valid TeX. */
async function renderFormula(code: string): Promise<string | null> {
  const katex = await loadKatex()
  // `trust: false` (the default) keeps \href and \url from making links.
  return katex.renderToString(code, { displayMode: true, throwOnError: true })
}

const PREVIEW_MESSAGES: Record<
  PreviewKind,
  Record<"empty" | "invalid", string>
> = {
  mermaid: {
    empty: "Write Mermaid code above to draw a diagram.",
    invalid: "This Mermaid code has an error, so the diagram cannot be drawn.",
  },
  math: {
    empty: "Write a TeX formula above to draw it.",
    invalid: "This formula has an error, so it cannot be drawn.",
  },
}

class CodeBlockView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private pre: HTMLElement
  private code: HTMLElement
  private preview: HTMLElement
  private node: ProseMirrorNode
  private timer: ReturnType<typeof setTimeout> | undefined
  // Drops a slower render that finishes after a newer one started.
  private version = 0
  private renderedCode: string | null = null
  private readonly languageClassPrefix: string

  constructor(
    node: ProseMirrorNode,
    options: { preClass: string; languageClassPrefix: string }
  ) {
    this.node = node
    this.languageClassPrefix = options.languageClassPrefix
    this.dom = document.createElement("div")
    this.dom.className = "envision-code-block"
    this.pre = document.createElement("pre")
    this.pre.className = options.preClass
    this.code = document.createElement("code")
    this.pre.append(this.code)
    this.preview = document.createElement("div")
    this.preview.className = "envision-mermaid-preview"
    this.preview.contentEditable = "false"
    this.dom.append(this.pre, this.preview)
    this.contentDOM = this.code
    watchTheme(this)
    this.sync(true)
  }

  /** Draw the diagram again, as after a theme change. */
  redraw() {
    if (this.kind !== "mermaid") return
    this.renderedCode = null
    this.sync(true)
  }

  private get kind() {
    return previewKind(this.node.attrs.language)
  }

  private sync(immediate = false) {
    const { language } = this.node.attrs
    const kind = this.kind
    this.code.className = language ? this.languageClassPrefix + language : ""
    this.dom.dataset.mermaid = kind === "mermaid" ? "true" : "false"
    if (kind) this.dom.dataset.preview = kind
    else delete this.dom.dataset.preview
    clearTimeout(this.timer)
    if (!kind) {
      this.version += 1
      this.renderedCode = null
      this.preview.replaceChildren()
      delete this.dom.dataset.state
      return
    }
    const code = this.node.textContent
    if (code === this.renderedCode) return
    if (immediate) void this.draw(code)
    else this.timer = setTimeout(() => void this.draw(code), RENDER_DELAY_MS)
  }

  private async draw(code: string) {
    const version = ++this.version
    const kind = this.kind
    if (!kind) return
    if (!code.trim()) {
      this.show(version, kind, code, null, "empty")
      return
    }
    const render = kind === "math" ? renderFormula : renderDiagram
    const markup = await render(code).catch(() => null)
    this.show(version, kind, code, markup, markup ? "ready" : "invalid")
  }

  private show(
    version: number,
    kind: PreviewKind,
    code: string,
    markup: string | null,
    state: "empty" | "invalid" | "ready"
  ) {
    if (version !== this.version || this.kind !== kind) return
    this.renderedCode = code
    this.dom.dataset.state = state
    if (markup) {
      // mermaid's strict mode has already sanitised the SVG (DOMPurify), and
      // KaTeX writes only its own markup for the formula.
      this.preview.innerHTML = markup
    } else {
      const message = document.createElement("p")
      message.className = "envision-mermaid-message"
      message.textContent =
        PREVIEW_MESSAGES[kind][state === "empty" ? "empty" : "invalid"]
      this.preview.replaceChildren(message)
    }
  }

  update(node: ProseMirrorNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.sync()
    return true
  }

  // Only the code is the document. The wrapper's data attributes and the
  // drawn diagram change outside it, and must not make ProseMirror redraw.
  ignoreMutation(mutation: { target: Node; type: string }) {
    if (mutation.type === "selection") return false
    return !this.contentDOM.contains(mutation.target)
  }

  stopEvent(event: Event) {
    return event.target instanceof Node && this.preview.contains(event.target)
  }

  destroy() {
    unwatchTheme(this)
    clearTimeout(this.timer)
    this.version += 1
  }
}

/**
 * The package's code block (highlighting, bubble menu, language attribute)
 * with a diagram under any block whose language is `mermaid`, and a formula
 * under any whose language is `math`. It saves the same HTML as the plain
 * code block.
 */
export const MermaidCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ({ node }) =>
      new CodeBlockView(node, {
        preClass: String(this.options.HTMLAttributes?.class ?? ""),
        languageClassPrefix: this.options.languageClassPrefix ?? "language-",
      })
  },
})
