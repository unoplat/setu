# React + TypeScript + Vite + shadcn/ui

This is a template for a new Vite project with React, TypeScript, and shadcn/ui.

## Browser tests

From `frontend/`, use Node 24 and the Bun version in `package.json`:

```sh
bun install --frozen-lockfile
./node_modules/.bin/playwright install --only-shell chromium
bun run test:typecheck
bun run test
```

On a fresh Ubuntu runner, add `--with-deps` to the Playwright install command
to install Chromium's system libraries. Run the install again after upgrading
Playwright. Use `bun run test editor` or `bun run test task-saves` for one suite.
Use **`bun run test`**, not `bun test`: the package script runs the project's
Vite+ Vitest version in headless Chromium.

The **Frontend (Chromium)** job in `.github/workflows/ci.yml` runs separately
from the Frappe **Server** job. It uses the same root Yarn install (which runs
Bun with the frozen frontend lockfile). The tests mount React components and
simulate Frappe requests; they need neither a site nor database credentials.
Neither test type-checking nor browser installation runs during `bench build`.

Keep `@vitest/browser-playwright` aligned with the Vitest version printed by
`./node_modules/.bin/vp --version` when updating Vite+.

## Adding components

To add components to your app, run the following command:

```bash
npx shadcn@latest add button
```

This will place the ui components in the `src/components` directory.

## Using components

To use the components in your app, import them as follows:

```tsx
import { Button } from "@/components/ui/button"
```
