# Envision docs

The user documentation site for Envision, built with [Fumadocs](https://fumadocs.dev) on
[TanStack Start](https://tanstack.com/start), and deployed to Cloudflare Workers.

**Run everything through mise:** `mise run <task>`. `mise tasks` lists them all.

```bash
cd envision-docs
mise trust --all && mise install   # Yarn 1.22.22 + Node 24.20.0
mise run install             # dependencies (yarn.lock)
mise run dev                 # http://localhost:3000
```

| Task                          | What it does                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `mise run install`            | Install dependencies from `yarn.lock` and generate the route tree                                                                            |
| `mise run dev`                | Dev server on http://localhost:3000                                                                                                          |
| `mise run build`              | Build for Cloudflare Workers; prerender every page into `.output/`                                                                           |
| `mise run preview`            | Serve the build with `wrangler dev`, like production                                                                                         |
| `mise run typecheck`          | Generate the route tree, then `tsc --noEmit`                                                                                                 |
| `mise run lint`               | oxlint                                                                                                                                       |
| `mise run format`             | oxfmt (`mise run format --check` only checks)                                                                                                |
| `mise run check-links`        | Validate links, heading anchors, and files in `public/` such as screenshots                                                                  |
| `mise run sync-release-notes` | Generate the stable release history from `origin/main:CHANGELOG.md`                                                                          |
| `mise run sync-screenshots`   | Rebuild `public/screenshots/` and their sizes from `unoplat-marketing` (`screenshots.json`; `MARKETING_DIR` overrides the sibling-repo path) |
| `mise run check`              | Typecheck, lint, check links and build (what CI runs)                                                                                        |
| `mise run deploy`             | Deploy `.output/` to Cloudflare (`--dry-run` checks the upload locally)                                                                      |

Writing pages? Read [`content/AUTHORING.md`](content/AUTHORING.md).

## How it works

- **Content**: `content/docs/**/*.mdx` plus a `meta.json` per folder for sidebar order. The collection
  is defined with the Fumadocs MDX macro in `src/lib/collections.ts`, kept apart from the server-side
  `loader()` in `src/lib/source.ts` (which would otherwise ship every Lucide icon to the browser).
  Global MDX options are in `source.config.ts`: the block id plugin for feedback, and heading IDs
  that leave out trailing badges and symbols (`## Home <Since />` is `#home`).
- **Routes** follow the official Fumadocs TanStack Start template: `src/routes/docs/route.tsx`
  loads the page tree once, and `src/routes/docs/$.tsx` renders a page. `/docs/<page>.md`,
  `/llms.txt` and `/llms-full.txt` serve Markdown for AI tools; `/og/docs/<page>/image.webp`
  serves Open Graph images; `/sitemap.xml` and `/robots.txt` are for search engines.
- **Site URL**: canonical links, link previews and the sitemap use `https://envision-docs.unoplat.io`
  from `src/lib/shared.ts`. For a local build, override it with `SITE_URL=https://… mise run build`.
- **Prerendering**: `mise run build` prerenders every page, its `.md` file, the search index,
  `llms*.txt`, the sitemap and robots.txt with TanStack Start, and the OG images with Nitro
  (TanStack Start saves prerendered responses as text, which would corrupt images). All of it is
  served as static assets without running the Worker. The Worker runs server functions: page data
  when a reader navigates inside the site (each click in the sidebar), and docs feedback.
- **Search** is the built-in ZBSearch in static mode: `/api/search` is prerendered to a JSON
  index and searched in the browser (`src/components/search.tsx`).

## Release notes

Release Please updates `CHANGELOG.md` on `main`. `mise run dev`, `mise run check-links` and
`mise run build` automatically generate `.cache/stable-releases.md` from that branch.
Fumadocs includes it in `content/docs/release-notes.mdx`, so the page, search index and
Markdown export all use the same stable releases. Edit the changelog on `main` to correct an
entry. The page omits commit IDs and repeated summaries within each section.

CI uses the checked-out changelog on `main` and on pull requests targeting `main`. Other
builds use `origin/main`. Locally, run `git fetch origin main` before starting the dev server
to pick up new releases. Builds work offline once that branch is available.

## Feedback (GitHub Discussions)

Every page has a "How is this guide?" widget at the bottom, and readers can select text to
comment on a block. Both post through TanStack Start server functions
(`src/lib/feedback/functions.ts`) to GitHub Discussions on `unoplat/setu`: one discussion per page,
titled `Feedback for /docs/<page>`, with each new piece of feedback added as a comment.

When GitHub credentials are missing (local dev), the category doesn't exist yet, or a call fails,
the widget says the feedback wasn't sent and offers **Finish on GitHub**: a pre-filled issue the
reader submits themselves. It only says "Thank you" when the feedback was really posted.

The server only accepts feedback for real docs pages, limits message size (2,000 characters),
neutralises `@mentions` so readers can't ping people, and allows 5 posts a minute per IP
(`FEEDBACK_LIMITER` in `wrangler.jsonc`, a Workers rate limiting binding).

### One-time setup

Discussions are enabled on `unoplat/setu`. To finish turning feedback on:

1. **Create the category**: in the Discussions tab, add a category named `Docs Feedback`
   (format: _Open-ended discussion_). Another name works if you set `GITHUB_DISCUSSION_CATEGORY`.
2. **Create a GitHub App** (org settings → Developer settings → GitHub Apps → New):
   - Repository permissions: **Discussions: Read and write**, **Metadata: Read-only**.
   - No webhook needed. Install it on `unoplat/setu` only.
   - Note the **App ID** and generate a **private key** (`.pem`).
3. **Add Worker secrets** (from `envision-docs/`, after `wrangler login` or with `CLOUDFLARE_API_TOKEN` set):

   ```bash
   yarn run wrangler secret put GITHUB_APP_ID
   yarn run wrangler secret put GITHUB_APP_PRIVATE_KEY < path/to/private-key.pem
   ```

   If the key is rejected, convert it to PKCS#8 first:
   `openssl pkcs8 -topk8 -inform PEM -outform PEM -nocrypt -in key.pem -out key-pkcs8.pem`.

   Instead of an app, `GITHUB_TOKEN` (a fine-grained token with Discussions read/write on the repo)
   also works, but posts as that user.

| Variable                                  | Where                                 | Default                         |
| ----------------------------------------- | ------------------------------------- | ------------------------------- |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | Worker secrets                        | none (falls back to issue link) |
| `GITHUB_TOKEN`                            | Worker secret, alternative to the app | none                            |
| `GITHUB_DISCUSSION_REPO`                  | `vars` in `wrangler.jsonc`            | `unoplat/setu`                  |
| `GITHUB_DISCUSSION_CATEGORY`              | `vars` in `wrangler.jsonc`            | `Docs Feedback`                 |

To test locally, put the same variables in `envision-docs/.dev.vars` (git-ignored) and run
`mise run build && mise run preview`. Never commit secrets.

## Deploying (Cloudflare Workers)

Only pushes to `main` that change `envision-docs/`, `CHANGELOG.md`, or the docs workflow
deploy the `envision-docs` Worker. GitHub Actions runs `mise run install`, `mise run check`,
then `mise run deploy` from that commit. Pull requests to `main` or `develop` run the checks
and build only. For a local preview, use `mise run preview` after building.

`unoplat/setu` inherits `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from the
organization's GitHub Actions secrets. The token needs permission to deploy Workers and
configure the custom domain. If creating a token, use Cloudflare's
[Edit Cloudflare Workers template](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#api-token)
scoped to the deployment account and the `unoplat.io` zone. Only the deploy step receives these secrets.

`wrangler.jsonc` registers `envision-docs.unoplat.io` as a
[Worker custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
Cloudflare creates the DNS record and TLS certificate on the first deploy. No manual CNAME is needed.
