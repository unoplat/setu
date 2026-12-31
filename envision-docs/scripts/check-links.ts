// Validates links in docs pages, following
// https://fumadocs.dev/docs/tanstack-start/markdown/validate-links
// and also checks that every local asset (e.g. `/screenshots/...`) exists in `public/`.
//
// Run with `mise run check-links` (tsx ./scripts/check-links.ts).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { TOCItemType } from 'fumadocs-core/toc';
import { type FileObject, printErrors, scanURLs, validateFiles } from 'next-validate-link';
import { register } from 'fumadocs-mdx/node';

// Lets Node import the MDX content outside of Vite; it must run before the source is imported.
// https://fumadocs.dev/docs/mdx/loader/node
register();
const { source } = await import('@/lib/source');

const publicDir = join(import.meta.dirname, '..', 'public');
/** URLs served by routes or prerendered files rather than pages */
const extraRoutes = [
  '/',
  '/llms.txt',
  '/llms-full.txt',
  '/api/search',
  '/robots.txt',
  '/sitemap.xml',
];

function getHeadings({ toc }: { toc: TOCItemType[] }): string[] {
  return toc.map((item) => item.url.slice(1));
}

async function getFiles() {
  return Promise.all(
    source.getPages().map(async (page): Promise<FileObject> => ({
      path: page.absolutePath ?? page.path,
      content: await page.data.getText('raw'),
      url: page.url,
      data: page.data,
    })),
  );
}

/** a path to a file in `public/`, like `/screenshots/guide/board.png` */
function isAssetPath(href: string) {
  return href.startsWith('/') && /\.[a-z0-9]+$/i.test(href.split(/[?#]/)[0]);
}

const scanned = await scanURLs({ preset: 'tanstack-start' });

// The scanner reads `routes/docs/$.tsx` as a catch-all that accepts any `/docs/*` URL.
// Replace the catch-alls with the real pages (and their headings), so links to pages
// that don't exist are reported.
scanned.fallbackUrls = [];
scanned.urls = new Map();
for (const page of source.getPages()) {
  scanned.urls.set(page.url, { hashes: getHeadings(await page.data.load()) });
  scanned.urls.set(`${page.url}.md`, {});
}
for (const url of extraRoutes) scanned.urls.set(url, {});

const files = await getFiles();

const results = await validateFiles(files, {
  scanned,
  markdown: {
    components: {
      Card: { attributes: ['href'] },
      Screenshot: { attributes: ['src'] },
    },
  },
  checkRelativePaths: 'as-url',
  // assets are checked against public/ below
  whitelist: (url) => isAssetPath(url),
});

// Check every local asset referenced from content: Markdown images, `src="..."`
// attributes (<Screenshot />, <img />) and links to files.
const assetPattern = /(?:\]\(|src=["'{]\s*["']?|href=["'])(\/[^)"'\s#?]+\.[a-z0-9]+)/gi;
let missingAssets = 0;

for (const file of files) {
  const lines = file.content.split('\n');
  lines.forEach((line, index) => {
    for (const match of line.matchAll(assetPattern)) {
      const asset = match[1];
      if (!existsSync(join(publicDir, decodeURI(asset)))) {
        missingAssets++;
        results.push({
          file: file.path,
          detected: [],
          errors: [
            {
              url: asset,
              line: index + 1,
              column: (match.index ?? 0) + 1,
              reason: new Error(`missing file: public${asset}`),
            },
          ],
        });
      }
    }
  });
}

printErrors(results, true);

const pageErrors = results.reduce((count, result) => count + result.errors.length, 0);
console.log(
  `Checked ${files.length} pages: ${pageErrors - missingAssets} broken links, ${missingAssets} missing assets.`,
);
