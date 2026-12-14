import { createFileRoute } from '@tanstack/react-router';
import { siteUrl } from '@/lib/shared';
import { source } from '@/lib/source';

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Prerendered at build time (`pages` in vite.config.ts).
// https://tanstack.com/start/latest/docs/framework/react/guide/hosting (Dynamic Sitemap)
export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () => {
        const urls = [
          `<url><loc>${siteUrl}/</loc></url>`,
          ...source.getPages().map((page) => {
            const lastmod = page.data.lastModified
              ? `<lastmod>${page.data.lastModified.toISOString()}</lastmod>`
              : '';
            return `<url><loc>${escapeXml(new URL(page.url, siteUrl).href)}</loc>${lastmod}</url>`;
          }),
        ];

        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
          { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
        );
      },
    },
  },
});
