import {
  remarkBlockId,
  type RemarkBlockIdOptions,
} from 'fumadocs-core/mdx-plugins/remark-block-id';
import { defineConfig } from 'fumadocs-mdx/config';
import Slugger from 'github-slugger';

// Global options for every collection (collections themselves are defined with the
// Macro API in src/lib/collections.ts). See https://fumadocs.dev/docs/mdx/global
const blockIdOptions: RemarkBlockIdOptions = {
  // marks blocks so <FeedbackText /> can attach block-level feedback
  addDataAttribute: 'feedback',
};

// Heading IDs: like the default slugger, but trailing separators are dropped, so a heading
// that ends in an inline badge (`## Home <Since />`) or a symbol (`with /`) gets `#home`,
// not `#home-`. `[#custom-id]` at the end of a heading still wins.
// https://fumadocs.dev/docs/headless/mdx/headings#custom-slugs
const slugger = new Slugger();
let currentRoot: unknown;

function headingSlug(root: unknown, _heading: unknown, text: string): string {
  if (root !== currentRoot) {
    // a new page: count duplicate headings per page
    currentRoot = root;
    slugger.reset();
  }
  return slugger.slug(text.replace(/[^\p{L}\p{N}]+$/u, ''));
}

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [[remarkBlockId, blockIdOptions]],
    remarkHeadingOptions: { slug: headingSlug },
  },
});
