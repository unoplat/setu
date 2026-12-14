import { createFileRoute } from '@tanstack/react-router';
import { siteUrl } from '@/lib/shared';

// Prerendered at build time (`pages` in vite.config.ts).
export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: () =>
        new Response(`User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`, {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
    },
  },
});
