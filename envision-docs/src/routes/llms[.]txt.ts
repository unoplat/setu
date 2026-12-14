import { createFileRoute } from '@tanstack/react-router';
import { docsLlms } from '@/lib/source';

export const Route = createFileRoute('/llms.txt')({
  server: {
    handlers: {
      GET: async ({ request }) =>
        // the prerenderer requests `/llms.txt/`, so drop the trailing slash
        (await docsLlms.serve(new URL(request.url).pathname.replace(/(.)\/$/, '$1'))) ??
        new Response(null, { status: 404 }),
    },
  },
});
