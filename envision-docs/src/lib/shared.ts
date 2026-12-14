import { createGetUrl } from 'fumadocs-core/source';

export const appName = 'Envision';
export const siteDescription =
  'User guide for Envision, the project management app for ERPNext: boards, tasks, modules, milestones, GitHub sync and more.';
export const docsRoute = '/docs';

/**
 * Public origin of the site, without a trailing slash: canonical URLs, `og:url`, absolute
 * `og:image`, the sitemap and robots.txt. Set `SITE_URL` when building
 * (`SITE_URL=https://… mise run build`); it is baked into the build. Vite exposes it as
 * `import.meta.env.SITE_URL` (`envPrefix` in vite.config.ts); `process.env` covers scripts
 * that run outside Vite.
 */
export const siteUrl = (
  (import.meta.env && import.meta.env.SITE_URL) ||
  (typeof process !== 'undefined' ? process.env.SITE_URL : undefined) ||
  'https://envision-docs.unoplat.io'
).replace(/\/+$/, '');
export const docsImageRoute = '/og/docs';

export const gitConfig = {
  user: 'unoplat',
  repo: 'setu',
  branch: 'main',
};

export const repoUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;
/** where the page files live inside the repo, used by "Edit on GitHub" */
export const contentDir = 'envision-docs/content/docs';
export const releasesUrl = `${repoUrl}/releases`;

export function getEditUrl(path: string) {
  return `${repoUrl}/blob/${gitConfig.branch}/${contentDir}/${encodeURI(path)}`;
}

const getImageUrl = createGetUrl(docsImageRoute);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, 'image.webp'];

  return { segments, url: getImageUrl(segments, page.locale) };
}
