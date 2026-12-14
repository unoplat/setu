// Lets Bun scripts import `@/lib/source` (Fumadocs MDX content) outside of Vite.
// https://fumadocs.dev/docs/mdx/loader/bun
import { createMdxPlugin } from 'fumadocs-mdx/bun';

await Bun.plugin(createMdxPlugin());
