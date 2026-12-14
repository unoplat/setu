import { createFileRoute } from '@tanstack/react-router';
import { docsLlms } from '@/lib/source';

export const Route = createFileRoute('/docs/{$}.md')({
  server: {
    handlers: {
      GET: async ({ request }) =>
        // the prerenderer requests `/page.md/`, so drop the trailing slash
        (await docsLlms.serve(new URL(request.url).pathname.replace(/(.)\/$/, '$1'))) ??
        new Response(null, { status: 404 }),
    },
  },
});
