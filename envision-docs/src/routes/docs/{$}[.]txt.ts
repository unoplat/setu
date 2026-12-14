import { createFileRoute } from '@tanstack/react-router';
import { docsLlms } from '@/lib/source';

export const Route = createFileRoute('/docs/{$}.txt')({
  server: {
    handlers: {
      GET: async ({ request }) =>
        // a request can end in a slash (`/page.txt/`), so drop it
        (await docsLlms.serve(new URL(request.url).pathname.replace(/(.)\/$/, '$1'))) ??
        new Response(null, { status: 404 }),
    },
  },
});
