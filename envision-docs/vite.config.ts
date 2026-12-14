import { glob } from 'node:fs/promises';
import react from '@vitejs/plugin-react';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { getSlugs } from 'fumadocs-core/source';
import { fumadocsMdx } from 'fumadocs-mdx/vite';
import { nitro } from 'nitro/vite';
import { docsRoute, getPageImageUrl } from './src/lib/shared';

const contentDir = 'content/docs';
const pageSlugs: string[][] = [];
for await (const entry of glob('**/*.{md,mdx}', { cwd: contentDir })) {
  pageSlugs.push(getSlugs(entry));
}

/**
 * The Markdown version of each page (`/docs/<page>.md`): the link crawler can't find them
 * on its own. Prerendered, they are static assets and never reach the Worker.
 */
const markdownPages = pageSlugs.map((slugs) => ({
  path: slugs.length === 0 ? `${docsRoute}.md` : `${docsRoute}/${slugs.join('/')}.md`,
}));

/**
 * Open Graph images (`/og/docs/<page>/image.webp`), only referenced from `<meta>`. They go
 * through Nitro's prerenderer: TanStack Start saves prerendered responses as text, which
 * corrupts images. https://fumadocs.dev/docs/tanstack-start/integrations/og/takumi
 */
const imageRoutes = pageSlugs.map((slugs) => getPageImageUrl({ slugs }).url);

export default defineConfig({
  server: {
    port: 3000,
  },
  // exposes SITE_URL (canonical URLs, og:url, sitemap) as import.meta.env.SITE_URL;
  // see src/lib/shared.ts
  envPrefix: ['VITE_', 'SITE_URL'],
  plugins: [
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart({
      prerender: {
        enabled: true,
        // follow <a href> links from `/` so every docs page becomes a static file
        crawlLinks: true,
        autoSubfolderIndex: true,
        failOnError: true,
        // the local Worker that serves prerender requests can answer 503 while it boots
        retryCount: 3,
        retryDelay: 1000,
      },
      pages: [
        { path: docsRoute },
        // static search index, searched in the browser (components/search.tsx)
        { path: '/api/search' },
        { path: '/llms.txt' },
        { path: '/llms-full.txt' },
        { path: '/robots.txt' },
        { path: '/sitemap.xml' },
        ...markdownPages,
      ],
    }),
    react(),
    // Cloudflare Workers: prerendered files are served as static assets without running
    // the Worker. The Worker runs server functions (page data on client-side navigation,
    // docs feedback) and anything that wasn't prerendered.
    // https://tanstack.com/start/latest/docs/framework/react/guide/hosting#nitro
    nitro({
      preset: 'cloudflare_module',
      cloudflare: {
        deployConfig: true,
        nodeCompat: true,
      },
      prerender: { routes: imageRoutes },
      // `vite dev` runs server code in Node. The default Cloudflare dev runner (miniflare)
      // fails to load the TanStack Start entry with this nitro release. Production
      // parity is checked with `mise run preview` (wrangler dev on the build).
      devServer: { runner: 'node-worker' },
    }),
  ],
  resolve: {
    tsconfigPaths: true,
    alias: {
      tslib: 'tslib/tslib.es6.js',
    },
  },
});
