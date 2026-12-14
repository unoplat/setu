// Small components for Envision page writers. Documented in content/AUTHORING.md.
import { ImageZoom } from 'fumadocs-ui/components/image-zoom';
import { FlaskConical, ShieldCheck, Sparkles } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
// written by `mise run sync-screenshots`: file -> [width, height]
import screenshotSizes from '@/lib/screenshot-sizes.json';

const sizes: Record<string, number[] | undefined> = screenshotSizes;

export interface ScreenshotProps {
  /** path under `public/`, e.g. `/screenshots/guide/board.png` */
  src: string;
  /** what the screenshot shows; read by screen readers and search */
  alt: string;
  /** optional short sentence shown under the image */
  caption?: ReactNode;
  /** `phone` limits the width so tall mobile captures stay readable */
  device?: 'desktop' | 'phone';
  /** intrinsic size; defaults to the size recorded by `mise run sync-screenshots` */
  width?: number;
  height?: number;
}

/** A zoomable app screenshot with an optional caption. */
export function Screenshot({
  src,
  alt,
  caption,
  device = 'desktop',
  width,
  height,
}: ScreenshotProps) {
  const phone = device === 'phone';
  const [knownWidth, knownHeight] = sizes[src] ?? (phone ? [390, 844] : [1440, 900]);

  return (
    <figure className={cn('not-prose my-6', phone && 'mx-auto max-w-[320px]')}>
      <ImageZoom
        src={src}
        alt={alt}
        width={width ?? knownWidth}
        height={height ?? knownHeight}
        loading="lazy"
        decoding="async"
        caption={typeof caption === 'string' ? caption : alt}
        className={cn(
          'h-auto w-full border bg-fd-card shadow-sm',
          phone ? 'rounded-[1.75rem]' : 'rounded-xl',
        )}
      />
      {caption && (
        <figcaption className="mt-2 text-center text-sm text-fd-muted-foreground">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

/** A keyboard key, e.g. `<Kbd>Ctrl</Kbd> + <Kbd>K</Kbd>`. */
export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex min-w-[1.5em] items-center justify-center rounded-md border border-b-2 bg-fd-muted px-1.5 py-px font-mono text-[0.8em] font-medium leading-normal text-fd-foreground align-baseline',
        className,
      )}
      {...props}
    />
  );
}

const badgeClass =
  'not-prose inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium align-middle whitespace-nowrap';

/** First development build after the stable v0.10.0 release. */
const firstDevBuild = '0.10.0-dev.10';

/**
 * Marks a new feature, right after the heading or sentence that introduces it.
 * - `<Since />`: in the stable release `version` (default 0.10). Renders "New in v0.10".
 * - `<Since dev />`: only in development builds, not in a stable release yet. Renders
 *   "Development builds".
 * Rules in content/AUTHORING.md.
 */
export function Since({
  version = '0.10',
  dev = false,
  className,
}: {
  version?: string;
  dev?: boolean;
  className?: string;
}) {
  const title = dev
    ? `Only in development builds (${firstDevBuild} and later); not yet in a stable release.`
    : `New in Envision v${version}. Update to v${version} or later to use it.`;

  return (
    <span
      title={title}
      className={cn(
        badgeClass,
        dev
          ? 'border-dashed border-fd-muted-foreground/40 bg-fd-muted text-fd-muted-foreground'
          : 'border-fd-primary/30 bg-fd-primary/10 text-fd-primary',
        className,
      )}
    >
      {dev ? (
        <FlaskConical className="size-3" aria-hidden />
      ) : (
        <Sparkles className="size-3" aria-hidden />
      )}
      {dev ? 'Development builds' : `New in v${version}`}
    </span>
  );
}

/** Notes the role a reader needs for the task, e.g. `<Requires role="Envision Administrator" />`. */
export function Requires({ role, className }: { role: string; className?: string }) {
  return (
    <span className={cn(badgeClass, 'bg-fd-muted text-fd-muted-foreground', className)}>
      <ShieldCheck className="size-3" aria-hidden />
      Requires <strong className="font-semibold text-fd-foreground">{role}</strong>
    </span>
  );
}
