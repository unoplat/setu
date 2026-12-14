import { z } from 'zod/mini';

/** Longest feedback message, checked in the form and again on the server. */
export const MAX_MESSAGE_LENGTH = 2000;
/** Longest quoted selection sent with block feedback. */
export const MAX_BLOCK_BODY_LENGTH = 1000;

/** full URL of the page where feedback was sent; only http(s) */
const pageUrl = z.url({ protocol: /^https?$/ }).check(z.maxLength(2048));
const message = z.string().check(z.trim(), z.minLength(1), z.maxLength(MAX_MESSAGE_LENGTH));

export const blockFeedback = z.object({
  url: pageUrl,
  // ids from remark-block-id, e.g. `1vmu6osqooxunjwiba2seatkgtoyybl87learnyhpia`
  blockId: z.string().check(z.regex(/^[\w-]{1,128}$/)),
  message,

  /** the referenced text of block */
  blockBody: z.string().check(z.maxLength(MAX_BLOCK_BODY_LENGTH)),
});

export const pageFeedback = z.object({
  opinion: z.enum(['good', 'bad']),
  url: pageUrl,
  message,
});

export const actionResponse = z.object({
  /** the posted discussion comment, or a pre-filled issue when `posted` is false */
  githubUrl: z.optional(z.string()),
  /** true only when the feedback was saved on GitHub for the reader */
  posted: z.optional(z.boolean()),
});

export type BlockFeedback = z.infer<typeof blockFeedback>;
export type PageFeedback = z.infer<typeof pageFeedback>;
export type ActionResponse = z.infer<typeof actionResponse>;
