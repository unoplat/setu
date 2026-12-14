import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  PageLastUpdate,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/docs/page';
import { Suspense, use } from 'react';
import { Feedback, FeedbackText } from '@/components/feedback/client';
import { useMDXComponents } from '@/components/mdx';
import { sendBlockFeedback, sendPageFeedback } from '@/lib/feedback/functions';
import { docsClient } from '@/lib/collections';
import { appName, getEditUrl, getPageImageUrl, siteUrl } from '@/lib/shared';
// only used inside `serverLoader`, which the build strips from the browser bundle
import { source } from '@/lib/source';

export const Route = createFileRoute('/docs/$')({
  component: Page,
  loader: async ({ params }) => {
    const slugs = params._splat?.split('/') ?? [];
    const data = await serverLoader({ data: slugs });
    await docsClient.getPage(data.path)?.preload();
    return data;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    // link previews and search engines need absolute URLs
    const url = new URL(loaderData.url, siteUrl).href;
    const image = new URL(loaderData.imageUrl, siteUrl).href;

    return {
      meta: [
        { title: `${loaderData.title} | ${appName} Docs` },
        ...(loaderData.description
          ? [
              { name: 'description', content: loaderData.description },
              { property: 'og:description', content: loaderData.description },
            ]
          : []),
        { property: 'og:title', content: loaderData.title },
        { property: 'og:url', content: url },
        { property: 'og:image', content: image },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { name: 'twitter:image', content: image },
      ],
      links: [{ rel: 'canonical', href: url }],
    };
  },
});

const serverLoader = createServerFn({
  method: 'GET',
})
  .validator((slugs: string[]) => slugs)
  .handler(async ({ data: slugs }) => {
    const page = source.getPage(slugs);
    if (!page) throw notFound();

    return {
      path: page.path,
      url: page.url,
      title: page.data.title,
      description: page.data.description,
      markdownUrl: `${page.url}.md`,
      imageUrl: getPageImageUrl(page).url,
      lastModified: page.data.lastModified?.toISOString(),
    };
  });

function Content({
  path,
  title,
  description,
  markdownUrl,
  lastModified,
}: {
  path: string;
  title: string;
  description?: string;
  markdownUrl: string;
  lastModified?: string;
}) {
  const page = docsClient.getPage(path);
  if (!page) throw new Error(`unknown page: ${path}`);

  const { toc } = use(page.load());
  const MDX = page.body;

  return (
    <DocsPage toc={toc}>
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <div className="flex flex-row gap-2 items-center border-b -mt-4 pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={getEditUrl(path)} />
      </div>
      <DocsBody>
        <FeedbackText onSendAction={(feedback) => sendBlockFeedback({ data: feedback })}>
          <MDX components={useMDXComponents()} />
        </FeedbackText>
      </DocsBody>
      <Feedback onSendAction={(feedback) => sendPageFeedback({ data: feedback })} />
      {lastModified && <PageLastUpdate date={new Date(lastModified)} />}
    </DocsPage>
  );
}

function Page() {
  const data = Route.useLoaderData();

  return (
    <Suspense>
      <Content {...data} />
    </Suspense>
  );
}
