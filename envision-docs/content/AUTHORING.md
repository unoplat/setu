# Writing Envision docs

How to write pages for the Envision docs site. Pages live in `content/docs/`; this file sits
outside it, so it is not published.

Preview while you write with `mise run dev` (http://localhost:3000/docs), and run
`mise run check-links` before you hand a page over.

## Pages and folders

Each page is an `.mdx` file. Its URL follows its path: `content/docs/guide/board.mdx` is
`/docs/guide/board`, and a folder's `index.mdx` is the folder's own page
(`keyboard-shortcuts/index.mdx` is `/docs/keyboard-shortcuts`).

Every folder has a `meta.json` that sets the sidebar title, icon and page order. Add a new page's
file name (without `.mdx`) to `pages`, or it is listed last. The root `meta.json` groups folders under
`---Section---` separators. Don't rename or move pages without updating every link to them.

### Frontmatter

Every page starts with exactly these three fields:

```mdx
---
title: The board
description: Plan work on a board of modules and statuses, and move tasks with drag and drop or the keyboard.
icon: SquareKanban
---
```

- `title`: short, sentence case, names the thing or the task (`Saved views`, `Install Envision`).
  It is the page's `<h1>`, so don't repeat it as a `#` heading in the body. Start the body with
  text or a `##` heading.
- `description`: one sentence saying what the reader can do with this page. Shown under the title,
  in search results and in link previews. Quote it if it contains a colon.
- `icon`: a [Lucide](https://lucide.dev/icons) icon name in PascalCase. Lucide 1.x renamed some
  icons (`Github` is gone, `HelpCircle` is `CircleQuestionMark`); if the sidebar shows no icon, the
  name is wrong.

## Voice

- **Plain and direct.** Write for someone who uses Envision at work, not for developers.
  Short sentences. One idea per paragraph.
- **Second person, task first.** "To add a subtask, open the task and select **Add subtask**."
  Lead with what the reader wants to do, then how.
- **UI labels in bold, exactly as the app shows them**: same words, same capitalization
  (**Save view**, **Only you**, **Switch to Desk**). Check the label in the app or in `frontend/src`;
  don't paraphrase it.
- **Menus and paths** use →: **Settings** → **Keyboard shortcuts**.
- **Product names**: always call the product and app *Envision*. Don't refer to *setu* in prose —
  `setu` is only the GitHub repository name (and appears only in literal repo URLs and CLI commands
  that require it). ERPNext and Frappe keep their names.
- Name keys with `<Kbd>` (below), not backticks.
- Use `code` only for things a person types or reads literally: commands, URLs, file names, field
  values.
- No marketing words ("powerful", "seamless", "simply"). Say what it does.

## Components

All of these work in any `.mdx` page without an import.

### Screenshot

```mdx
<Screenshot
  src="/screenshots/guide/board-overview.webp"
  alt="A project board with modules as rows and statuses as columns."
  caption="Each row is a module; each column is a status."
/>

<Screenshot src="/screenshots/guide/mobile-tab-bar.webp" alt="..." device="phone" />
```

| Prop | Required | Notes |
| --- | --- | --- |
| `src` | yes | Path under `public/`, always starting `/screenshots/<section>/`. |
| `alt` | yes | What the image shows, for screen readers and search. A full sentence. |
| `caption` | no | One short sentence shown under the image. Don't repeat the surrounding text. |
| `device` | no | `desktop` (default) or `phone`. `phone` limits the width so tall captures stay readable. |
| `width`, `height` | no | Intrinsic size in pixels, to avoid layout shift. Leave them out: `mise run sync-screenshots` records each file's size. |

Screenshots are zoomable, lazy-loaded, with a rounded border. Use them for screens the reader
has to find something on. Use the curated files listed in `screenshots.json` (copy them in with
`mise run sync-screenshots`); `mise run check-links` fails when a referenced file is missing.
Plain Markdown images (`![alt](/screenshots/...)`) are zoomable too, but prefer `<Screenshot>`.

### Kbd

```mdx
Press <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> (<Kbd>⌘</Kbd> + <Kbd>K</Kbd> on a Mac) to open search.
```

One `<Kbd>` per key. Write the key as printed on the keyboard: `Ctrl`, `Shift`, `Alt`, `Enter`,
`Esc`, `⌘`, `↑`. Give the Mac variant when it differs.

### Since

```mdx
## My todos <Since />

Keep personal lists of work outside projects. <Since />

## What's on Home <Since dev />
```

Two badges:

- `<Since />` renders **New in v0.10**: the feature is in the stable v0.10.0 release
  (up to `0.10.0-dev.9`). `version` defaults to `0.10`.
- `<Since dev />` renders **Development builds**, with the tooltip "Only in development builds
  (0.10.0-dev.10 and later); not yet in a stable release."

**Rules:**

- The docs describe the `develop` branch. Check which release first has a feature with
  `git merge-base --is-ancestor <commit> v0.10.0`: in v0.10.0 → `<Since />`; only on develop →
  `<Since dev />`. Features from v0.9 or earlier get no badge.
- Put the badge right after the specific new thing: the page's first `##` heading when the whole
  page is new, or the heading, sentence or table row of a new feature inside an older page. Don't
  badge a section that already existed because one item in it is new; badge that item. (The phone
  tab bar existed in v0.9, so only its new tabs get a badge.)
- Don't use it for changes to existing features.
- When a release ships as stable, turn its `<Since dev />` badges into `<Since />`, and remove the
  badges of the release before it.
- A badge at the end of a heading doesn't change the anchor: `## Home <Since dev />` is `#home`.

### Requires

```mdx
<Requires role="Envision Administrator" />
```

A small inline note naming the role the task needs. Put it right under the heading of the task,
before the steps. Use the role names exactly as in Frappe: `Envision User`,
`Envision Administrator`, `System Manager`.

### Steps

For procedures of three or more steps:

```mdx
<Steps>
<Step>
### Open the project

Select the project in the sidebar.
</Step>
<Step>
### Add a task

Select **New task** at the top of a column.
</Step>
</Steps>
```

For short procedures, a numbered Markdown list is fine.

### Tabs

When the steps differ by platform or setup:

```mdx
<Tabs items={['Desktop', 'Android', 'iPhone and iPad']}>
<Tab value="Desktop">...</Tab>
<Tab value="Android">...</Tab>
<Tab value="iPhone and iPad">...</Tab>
</Tabs>
```

Each `Tab` `value` must match an entry in `items`.

### Callout

```mdx
<Callout title="Deleting can't be undone">
Cancel the task instead if you might need it later.
</Callout>

<Callout type="warn">Only Envision Administrators can see this setting.</Callout>
```

`type` is `info` (default), `warn`, `error`, `success` or `idea`. Use callouts sparingly: for
something that can lose data, block the reader, or surprise them. Not for ordinary tips.

### Accordions

For FAQs and optional detail:

```mdx
<Accordions type="single">
<Accordion title="Does Envision change my ERPNext data?">
...
</Accordion>
</Accordions>
```

### Cards

For "next steps" and section overviews:

```mdx
<Cards>
  <Card title="The board" href="/docs/guide/board" description="Plan work by module and status." />
  <Card title="Saved views" href="/docs/guide/saved-views" />
</Cards>
```

## Links

- Link to other pages with absolute paths: `[saved views](/docs/guide/saved-views)`, or to a
  heading: `/docs/guide/board#move-a-task`. Heading anchors are the heading text in lowercase with
  dashes; badges such as `<Since />` and trailing symbols are left out (`## Home <Since />` is
  `#home`). To pin an anchor, end the heading with `[#my-anchor]`, after any badge.
- `mise run check-links` reports links to missing pages or headings and missing files under `public/`.
- Link to GitHub as `https://github.com/unoplat/setu/...`.

## Feedback

Every page shows a feedback widget at the bottom, and readers can select text to comment on a
paragraph. You don't need to add anything.
