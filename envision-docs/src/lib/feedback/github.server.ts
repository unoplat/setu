// Server-only: forwards docs feedback to GitHub Discussions.
// Adapted from https://fumadocs.dev/docs/tanstack-start/integrations/feedback#integrating-with-github-discussion
// Environment is read per call (never at module scope): on Cloudflare Workers the
// bindings are only available while a request is being handled.
//
// Hardened for a public Worker: input is size-limited by the schema, feedback is only
// accepted for real docs pages (the discussion title and link come from the page, not the
// client), @mentions in reader text are neutralised, and each IP is rate limited.
import { getRequest, getRequestUrl } from '@tanstack/react-start/server';
import { App, Octokit } from 'octokit';
import type { ActionResponse, BlockFeedback, PageFeedback } from '@/components/feedback/schema';
import { gitConfig } from '@/lib/shared';
import { source } from '@/lib/source';

const DEFAULT_CATEGORY = 'Docs Feedback';

interface FeedbackConfig {
  owner: string;
  repo: string;
  category: string;
  appId?: string;
  privateKey?: string;
  token?: string;
}

function getConfig(): FeedbackConfig {
  const [owner = gitConfig.user, repo = gitConfig.repo] = (
    process.env.GITHUB_DISCUSSION_REPO ?? `${gitConfig.user}/${gitConfig.repo}`
  ).split('/');

  return {
    owner,
    repo,
    category: process.env.GITHUB_DISCUSSION_CATEGORY || DEFAULT_CATEGORY,
    appId: process.env.GITHUB_APP_ID,
    // secrets stored in one line keep their newlines as `\n`
    privateKey: process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    token: process.env.GITHUB_TOKEN,
  };
}

let cachedOctokit: { key: string; octokit: Octokit } | undefined;

async function getOctokit(config: FeedbackConfig): Promise<Octokit | null> {
  if (config.appId && config.privateKey) {
    const key = `app:${config.appId}:${config.owner}/${config.repo}`;
    if (cachedOctokit?.key === key) return cachedOctokit.octokit;

    const app = new App({ appId: config.appId, privateKey: config.privateKey });
    const { data } = await app.octokit.request('GET /repos/{owner}/{repo}/installation', {
      owner: config.owner,
      repo: config.repo,
      headers: { 'X-GitHub-Api-Version': '2022-11-28' },
    });
    const octokit = await app.getInstallationOctokit(data.id);
    cachedOctokit = { key, octokit };
    return octokit;
  }

  if (config.token) {
    const key = `token:${config.owner}/${config.repo}`;
    if (cachedOctokit?.key === key) return cachedOctokit.octokit;
    const octokit = new Octokit({ auth: config.token });
    cachedOctokit = { key, octokit };
    return octokit;
  }

  return null;
}

interface RepositoryInfo {
  id: string;
  discussionCategories: { nodes: { id: string; name: string }[] };
}

let cachedDestination: { key: string; info: RepositoryInfo } | undefined;

async function getDestination(octokit: Octokit, config: FeedbackConfig) {
  const key = `${config.owner}/${config.repo}`;
  if (cachedDestination?.key === key) return cachedDestination.info;

  const { repository } = await octokit.graphql<{ repository: RepositoryInfo }>(
    `query ($owner: String!, $repo: String!) {
      repository(owner: $owner, name: $repo) {
        id
        discussionCategories(first: 25) { nodes { id name } }
      }
    }`,
    { owner: config.owner, repo: config.repo },
  );

  // cache only once the category exists, so creating it later takes effect without a redeploy
  if (repository.discussionCategories.nodes.some((item) => item.name === config.category)) {
    cachedDestination = { key, info: repository };
  }
  return repository;
}

/**
 * When feedback can't be posted for the reader (local dev, missing secrets, no Discussions
 * category, GitHub errors): a pre-filled GitHub issue they finish and submit themselves.
 * `posted: false` makes the widget say so instead of thanking them.
 */
function fallback(config: FeedbackConfig, title: string, body: string): ActionResponse {
  const url = new URL(`https://github.com/${config.owner}/${config.repo}/issues/new`);
  url.searchParams.set('title', title);
  url.searchParams.set('body', body);
  url.searchParams.set('labels', 'documentation');
  return { githubUrl: url.href, posted: false };
}

/** Readers' text must not ping people or teams: `@name` becomes `@\u200bname`. */
function neutraliseMentions(text: string): string {
  return text.replace(/@(?=[\w-])/g, '@\u200b');
}

function quote(text: string): string {
  return text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** the `FEEDBACK_LIMITER` binding from wrangler.jsonc; absent in `vite dev` */
function getRateLimiter(): RateLimiter | undefined {
  const request = getRequest() as Request & {
    runtime?: { cloudflare?: { env?: Record<string, unknown> } };
  };
  const env =
    request.runtime?.cloudflare?.env ??
    (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const limiter = env?.FEEDBACK_LIMITER as RateLimiter | undefined;
  return typeof limiter?.limit === 'function' ? limiter : undefined;
}

/** Per-IP limit (see `ratelimits` in wrangler.jsonc). Throws when the reader sends too much. */
async function checkRateLimit() {
  const limiter = getRateLimiter();
  if (!limiter) return;

  const ip = getRequest().headers.get('cf-connecting-ip') ?? 'unknown';
  const { success } = await limiter.limit({ key: ip });
  if (!success) {
    throw new Error('Too much feedback from your network. Please wait a minute and try again.');
  }
}

/** The docs page that `pageUrl` points at, or an error: feedback is only for real pages. */
function resolvePage(pageUrl: string) {
  const { pathname } = new URL(pageUrl);
  const page = source.getPageByHref(pathname.replace(/(.)\/$/, '$1'))?.page;
  if (!page) throw new Error('Feedback can only be sent from a docs page.');

  return { path: page.url, href: new URL(page.url, getRequestUrl().origin).href };
}

/** Add the feedback to the discussion of its subject (a page), creating it when needed. */
async function createDiscussionThread(subject: string, body: string): Promise<ActionResponse> {
  const config = getConfig();
  const title = `Feedback for ${subject}`;

  let octokit: Octokit | null;
  try {
    octokit = await getOctokit(config);
  } catch (error) {
    console.error('[feedback] GitHub authentication failed', error);
    return fallback(config, title, body);
  }

  if (!octokit) {
    console.warn(
      '[feedback] GITHUB_APP_ID/GITHUB_APP_PRIVATE_KEY or GITHUB_TOKEN not set; returning a pre-filled issue link.',
    );
    return fallback(config, title, body);
  }

  try {
    const destination = await getDestination(octokit, config);
    const category = destination.discussionCategories.nodes.find(
      (item) => item.name === config.category,
    );
    if (!category) {
      throw new Error(
        `Create a "${config.category}" category in GitHub Discussions of ${config.owner}/${config.repo}.`,
      );
    }

    const { search } = await octokit.graphql<{
      search: { nodes: { id: string; title: string; url: string }[] };
    }>(
      `query ($query: String!) {
        search(type: DISCUSSION, query: $query, first: 10) {
          nodes { ... on Discussion { id title url } }
        }
      }`,
      { query: `"${title}" in:title repo:${config.owner}/${config.repo} author:@me` },
    );

    const discussion = search.nodes.find((item) => item.title === title);

    if (discussion) {
      const result = await octokit.graphql<{
        addDiscussionComment: { comment: { id: string; url: string } };
      }>(
        `mutation ($discussionId: ID!, $body: String!) {
          addDiscussionComment(input: { discussionId: $discussionId, body: $body }) {
            comment { id url }
          }
        }`,
        { discussionId: discussion.id, body },
      );
      return { githubUrl: result.addDiscussionComment.comment.url, posted: true };
    }

    const result = await octokit.graphql<{
      createDiscussion: { discussion: { id: string; url: string } };
    }>(
      `mutation ($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
        createDiscussion(
          input: { repositoryId: $repositoryId, categoryId: $categoryId, title: $title, body: $body }
        ) {
          discussion { id url }
        }
      }`,
      { repositoryId: destination.id, categoryId: category.id, title, body },
    );
    return { githubUrl: result.createDiscussion.discussion.url, posted: true };
  } catch (error) {
    console.error('[feedback] could not post to GitHub Discussions', error);
    return fallback(config, title, body);
  }
}

export async function onPageFeedbackAction(feedback: PageFeedback): Promise<ActionResponse> {
  const page = resolvePage(feedback.url);
  await checkRateLimit();
  const opinion = feedback.opinion === 'good' ? '👍 Good' : '👎 Bad';

  return createDiscussionThread(
    page.path,
    `[${opinion}] ${neutraliseMentions(feedback.message)}\n\n> Forwarded from docs feedback on [${page.path}](${page.href}).`,
  );
}

export async function onBlockFeedbackAction(feedback: BlockFeedback): Promise<ActionResponse> {
  const page = resolvePage(feedback.url);
  await checkRateLimit();
  const link = `${page.href}#${feedback.blockId}`;

  return createDiscussionThread(
    page.path,
    `${quote(neutraliseMentions(feedback.blockBody))}\n\n${neutraliseMentions(feedback.message)}\n\n> [Forwarded from docs feedback](${link}).`,
  );
}
