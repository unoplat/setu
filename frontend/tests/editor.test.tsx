import type { Editor, TiptapEditorHTMLElement } from "@tiptap/react"
import { expect, it, vi } from "vite-plus/test"
import { page, userEvent } from "vite-plus/test/browser"

import DescriptionEditor from "@/components/create-project/description-editor"
import DescriptionView from "@/components/create-project/description-view"
import CommentEditor from "@/components/milestones/comment-editor"

import { mount } from "./mount"

vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}))
vi.mock("@/lib/frappe-query", () => ({ useFrappe: () => ({ call: {} }) }))

const description = (
  <DescriptionEditor
    value="<p>plain text</p>"
    expanded={false}
    onChange={vi.fn()}
  />
)
const comment = (
  <CommentEditor flavour="github" onChange={vi.fn()} onFocusChange={vi.fn()} />
)
const drawing =
  "data:image/png;filename=excalidraw-demo.png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="

// Tiptap exposes its editor on the mounted ProseMirror element. Seed structured
// documents through its commands; use real keyboard and pointer input for edits.
async function getEditor(host: HTMLElement, index = 0) {
  return vi.waitFor(
    () => {
      const editor =
        host.querySelectorAll<TiptapEditorHTMLElement>(".ProseMirror")[index]
          ?.editor
      if (!editor?.isInitialized)
        throw new Error(`Editor ${index} is not ready`)
      return editor
    },
    { timeout: 5000 }
  )
}

function position(editor: Editor, text: string) {
  let found: number | undefined
  editor.state.doc.descendants((node, pos) => {
    if (node.text?.includes(text)) found = pos + node.text.indexOf(text)
  })
  if (found === undefined) throw new Error(`Missing text: ${text}`)
  return found
}

// Identify the active menu by its ProseMirror key, and also check its real
// layout. A plugin can be registered without ever rendering a visible menu.
async function onlyMenu(editor: Editor, kind: string) {
  return vi.waitFor(
    () => {
      const keys = editor.state.plugins.flatMap((plugin) => {
        if (!("key" in plugin) || typeof plugin.key !== "string") return []
        return /^(RichTextBubble|ExcalidrawImageBubble)/.test(plugin.key)
          ? [plugin.key.split("$")[0]]
          : []
      })
      expect(keys).toEqual([`RichTextBubble${kind}`])
      const menus = Array.from(editor.view.dom.parentElement!.children).filter(
        (node): node is HTMLElement =>
          node instanceof HTMLElement &&
          node.style.position === "absolute" &&
          node.style.visibility === "visible" &&
          node.getBoundingClientRect().height > 0
      )
      expect(menus).toHaveLength(1)
      return menus[0]
    },
    { timeout: 5000 }
  )
}

it("keeps the whole label when editing a URL from a keyboard selection", async () => {
  const { host } = mount(
    <DescriptionEditor
      value='<p><a href="https://example.org">project notes</a></p>'
      expanded={false}
      onChange={vi.fn()}
    />
  )
  const editor = await getEditor(host)
  editor.chain().focus().setTextSelection(1).run()
  await expect.poll(() => editor.isFocused).toBe(true)
  await userEvent.keyboard(
    "{Shift>}{ArrowRight}{ArrowRight}{ArrowRight}{/Shift}"
  )
  expect(window.getSelection()?.toString()).toBe("pro")
  const menu = await onlyMenu(editor, "Link")
  await userEvent.click(menu.querySelectorAll("button")[1])
  await expect
    .poll(
      () => menu.querySelector<HTMLInputElement>('input[type="text"]')?.value
    )
    .toBe("project notes")
  await userEvent.fill(
    menu.querySelector<HTMLInputElement>('input[type="url"]')!,
    "https://example.net"
  )
  await userEvent.click(Array.from(menu.querySelectorAll("button")).at(-1)!)
  await expect
    .poll(() => editor.getAttributes("link").href)
    .toBe("https://example.net")
  expect(editor.getText()).toBe("project notes")
})

it("switches from a table to text and link actions, even when a quote mounts", async () => {
  const { host, render } = mount(<>{description}</>)
  const editor = await getEditor(host)
  editor.commands.setContent(
    '<table><tbody><tr><td><p>plain <a href="https://example.org">link text</a></p></td></tr></tbody></table>'
  )
  const plain = position(editor, "plain")
  const link = position(editor, "link text")
  editor
    .chain()
    .focus()
    .setTextSelection(plain + 1)
    .run()
  await onlyMenu(editor, "Table")
  editor.commands.setTextSelection({ from: plain, to: plain + 5 })
  await onlyMenu(editor, "Text")
  editor.commands.setTextSelection({ from: link, to: link + 4 })
  await onlyMenu(editor, "Link")
  render(
    <>
      {description}
      <DescriptionView value="<p>quoted</p>" />
    </>
  )
  await getEditor(host, 1)
  await onlyMenu(editor, "Link")
  editor.commands.setTextSelection({ from: plain, to: plain + 5 })
  await onlyMenu(editor, "Text")
})

it("renders a read-only image and table without disabling a writable editor", async () => {
  const { host } = mount(
    <>
      {description}
      <DescriptionView
        value={`<p>Quote <img src="${drawing}" inline="true"></p><table><tbody><tr><td><p>nested</p></td></tr></tbody></table>`}
      />
    </>
  )
  const editor = await getEditor(host)
  const quote = await getEditor(host, 1)
  expect(quote.isEditable).toBe(false)
  expect(quote.view.dom.querySelector("table")?.textContent).toContain("nested")
  expect(quote.view.dom.querySelector("img")).not.toBeNull()
  editor.chain().focus().setTextSelection({ from: 1, to: 3 }).run()
  await onlyMenu(editor, "Text")
})

it("gives text and links priority over column actions", async () => {
  const editor = await getEditor(mount(description).host)
  editor.commands.setContent({
    type: "doc",
    content: [
      {
        type: "columns",
        content: ["first", "last"].map((text) => ({
          type: "column",
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        })),
      },
    ],
  })
  const from = position(editor, "first")
  editor
    .chain()
    .focus()
    .setTextSelection(from + 2)
    .run()
  await onlyMenu(editor, "Columns")
  editor.commands.setTextSelection({ from, to: from + 5 })
  await onlyMenu(editor, "Text")
  editor.commands.setLink({ href: "https://example.org" })
  await onlyMenu(editor, "Link")
})

it("combines drawing and image controls, but shows only text actions for a wider range", async () => {
  const editor = await getEditor(mount(description).host)
  editor.commands.setContent({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "start" },
          { type: "image", attrs: { src: drawing, inline: true } },
          { type: "text", text: "end" },
        ],
      },
    ],
  })
  editor
    .chain()
    .focus()
    .setNodeSelection(position(editor, "end") - 1)
    .run()
  const menu = await onlyMenu(editor, "Image")
  expect(menu.innerText).toContain("Edit drawing")
  expect(menu.querySelectorAll("button").length).toBeGreaterThan(1)
  editor.commands.setTextSelection({
    from: position(editor, "start"),
    to: position(editor, "end") + 3,
  })
  await onlyMenu(editor, "Text")
  expect(document.body.innerText).not.toContain("Edit drawing")
})

it("keeps GitHub slash commands after a full editor opens and closes", async () => {
  const { host, render } = mount(<>{comment}</>)
  const editor = await getEditor(host)
  render(
    <>
      {comment}
      {description}
    </>
  )
  const full = await getEditor(host, 1)
  full.commands.clearContent()
  await userEvent.click(full.view.dom)
  await userEvent.keyboard("/")
  await expect.element(page.getByText("Columns", { exact: true })).toBeVisible()
  expect(document.body.innerText).not.toContain("Footnote")
  await userEvent.keyboard("{Escape}")
  render(<>{comment}</>)
  await userEvent.click(editor.view.dom)
  await userEvent.keyboard("/")
  await expect
    .element(page.getByText("Footnote", { exact: true }))
    .toBeVisible()
  expect(document.body.innerText).not.toContain("Columns")
  await userEvent.keyboard("{Escape}")
})

it("leaves Enter to the editor when no slash command matches", async () => {
  const editor = await getEditor(mount(description).host)
  editor.commands.clearContent()
  await userEvent.click(editor.view.dom)
  await userEvent.keyboard("/nonexistent")
  await expect
    .poll(() => document.querySelector("[data-richtext-portal]"))
    .not.toBeNull()
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => editor.state.doc.childCount).toBe(2)
})

it("treats a slash in a GitHub code block as plain text while another editor is mounted", async () => {
  const { host } = mount(
    <>
      {comment}
      {description}
    </>
  )
  const editor = await getEditor(host)
  await getEditor(host, 1)
  editor.commands.setContent("<pre><code></code></pre>")
  editor.chain().focus().setTextSelection(1).run()
  await expect.poll(() => editor.isFocused).toBe(true)
  await userEvent.keyboard("/tmp")
  expect(document.querySelector("[data-richtext-portal]")).toBeNull()
  await userEvent.keyboard("{Enter}")
  await expect
    .poll(() => editor.state.doc.firstChild?.textContent)
    .toBe("/tmp\n")
})
