import { defineDocs } from 'fumadocs-mdx/macro';

// Collections live apart from `loader()` in source.ts: the browser runs the whole module
// that `docsClient` is imported from, and source.ts pulls in every Lucide icon.
// https://fumadocs.dev/docs/mdx/macro#browser
export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // date of the last Git commit of each page (needs full Git history in CI)
    lastModified: true,
  },
});

export const docsClient = docs.client();
