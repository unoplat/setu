// Server functions for the docs feedback widgets. Safe to import from client code:
// the build replaces the handlers with RPC stubs in the browser bundle.
import { createServerFn } from '@tanstack/react-start';
import {
  type BlockFeedback,
  blockFeedback,
  type PageFeedback,
  pageFeedback,
} from '@/components/feedback/schema';
import { onBlockFeedbackAction, onPageFeedbackAction } from './github.server';

export const sendPageFeedback = createServerFn({ method: 'POST' })
  .validator((feedback: PageFeedback) => pageFeedback.parse(feedback))
  .handler(({ data }) => onPageFeedbackAction(data));

export const sendBlockFeedback = createServerFn({ method: 'POST' })
  .validator((feedback: BlockFeedback) => blockFeedback.parse(feedback))
  .handler(({ data }) => onBlockFeedbackAction(data));
