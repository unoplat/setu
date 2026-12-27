#!/usr/bin/env node
/**
 * Regenerates public/screenshots/** from the original captures in unoplat-marketing.
 *
 * Reads ../screenshots.json. Each entry's `source` is relative to the marketing repo
 * root (override with MARKETING_DIR). Each image is optionally cropped and partly
 * blurred (`transform`), downscaled (desktop ≤ 1600 px wide, phone ≤ 600 px wide),
 * stripped of metadata and written as WebP (quality 82) to public/<file>.
 *
 * Idempotent: an output is rebuilt only when its source, the manifest entry or this
 * script's settings change (tracked in node_modules/.cache/sync-screenshots.json). WebP
 * files under public/screenshots that are no longer in the manifest are removed.
 *
 * Also writes src/lib/screenshot-sizes.json (file -> [width, height]), which <Screenshot>
 * uses to reserve the right space before an image loads.
 *
 * Uses ImageMagick (`magick`) when it is on PATH, otherwise `sharp`.
 *
 * Usage (from envision-docs/):  mise run sync-screenshots [--force] [--check]
 * The marketing repo is expected next to this one (../../unoplat-marketing from here);
 * set MARKETING_DIR to point elsewhere.
 *   --force  rebuild every image
 *   --check  only verify that every source exists; write nothing
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type Entry = {
  file: string;
  source: string | null;
  page: string;
  alt: string;
  caption: string;
  device: 'desktop' | 'phone';
  theme: 'dark' | 'light';
  uiVersion: string;
  staleNotes: string | null;
  edits: string | null;
  /** Applied in this order on the full-size source, before resizing. Geometry is WxH+X+Y in source pixels. */
  transform?: { crop?: string; blur?: string[] };
};

const QUALITY = 82;
const MAX_WIDTH = { desktop: 1600, phone: 600 } as const;
const BLUR_SIGMA = 24;
const SETTINGS = `q${QUALITY}-d${MAX_WIDTH.desktop}-p${MAX_WIDTH.phone}-b${BLUR_SIGMA}`;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// sibling checkout by default: <parent>/setu/envision-docs and <parent>/unoplat-marketing
const marketingDir = resolve(
  process.env.MARKETING_DIR ?? join(root, '..', '..', 'unoplat-marketing'),
);
const publicDir = join(root, 'public');
const outDir = join(publicDir, 'screenshots');
// Build cache lives outside public/ so it is never deployed; deleting it just forces a rebuild.
const stateFile = join(root, 'node_modules', '.cache', 'sync-screenshots.json');
const sizesFile = join(root, 'src', 'lib', 'screenshot-sizes.json');
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const checkOnly = args.has('--check');

const entries: Entry[] = JSON.parse(readFileSync(join(root, 'screenshots.json'), 'utf8'));

const missing = entries.filter((e) =>
  e.source === null
    ? !existsSync(join(publicDir, e.file))
    : !existsSync(join(marketingDir, e.source)),
);
if (missing.length) {
  console.error(
    `Missing ${missing.length} source image(s) under ${marketingDir} (set MARKETING_DIR):`,
  );
  for (const e of missing) console.error(`  ${e.source ?? e.file}`);
  process.exit(1);
}
const dupes = entries.map((e) => e.file).filter((f, i, a) => a.indexOf(f) !== i);
if (dupes.length) {
  console.error(`Duplicate output files in screenshots.json: ${[...new Set(dupes)].join(', ')}`);
  process.exit(1);
}
if (checkOnly) {
  console.log(`OK: all ${entries.length} sources found under ${marketingDir}`);
  process.exit(0);
}

const hasMagick = spawnSync('magick', ['-version'], { stdio: 'ignore' }).status === 0;
// `sharp` is an optional fallback, not a dependency; typed loosely so the script type-checks without it.
type Sharp = (input: Buffer) => any;
let sharp: Sharp | undefined;
if (!hasMagick) {
  try {
    const mod = 'sharp';
    sharp = ((await import(mod)) as { default: Sharp }).default;
  } catch {
    console.error(
      'Neither ImageMagick (`magick`) nor the `sharp` package is available. Install one and retry.',
    );
    process.exit(1);
  }
}

const state: Record<string, string> = existsSync(stateFile)
  ? JSON.parse(readFileSync(stateFile, 'utf8'))
  : {};
const nextState: Record<string, string> = {};

function parseGeometry(g: string) {
  const m = /^(\d+)x(\d+)\+(\d+)\+(\d+)$/.exec(g);
  if (!m) throw new Error(`Bad geometry "${g}" (expected WxH+X+Y)`);
  const [width, height, left, top] = m.slice(1).map(Number);
  return { width, height, left, top };
}

async function render(e: Entry, src: string, out: string) {
  const max = MAX_WIDTH[e.device];
  const { crop, blur = [] } = e.transform ?? {};
  if (hasMagick) {
    const cmd = [src];
    if (crop) cmd.push('-crop', crop, '+repage');
    for (const g of blur) cmd.push('-region', g, '-blur', `0x${BLUR_SIGMA}`, '+region');
    cmd.push(
      '-resize',
      `${max}x>`,
      '-strip',
      '-quality',
      String(QUALITY),
      '-define',
      'webp:method=6',
      out,
    );
    const r = spawnSync('magick', cmd, { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`magick failed for ${e.source}`);
    return;
  }
  let buf = readFileSync(src);
  if (crop) buf = await sharp!(buf).extract(parseGeometry(crop)).png().toBuffer();
  for (const g of blur) {
    const geo = parseGeometry(g);
    const patch = await sharp!(buf).extract(geo).blur(BLUR_SIGMA).png().toBuffer();
    buf = await sharp!(buf)
      .composite([{ input: patch, left: geo.left, top: geo.top }])
      .png()
      .toBuffer();
  }
  await sharp!(buf)
    .resize({ width: max, withoutEnlargement: true })
    .webp({ quality: QUALITY, effort: 6 })
    .toFile(out);
}

let built = 0;
let skipped = 0;
for (const e of entries) {
  if (!e.file.startsWith('/screenshots/') || !e.file.endsWith('.webp')) {
    throw new Error(`"${e.file}" must be /screenshots/<section>/<name>.webp`);
  }
  const out = join(publicDir, e.file);
  if (e.source === null) {
    skipped++;
    continue;
  }
  const src = join(marketingDir, e.source);
  const key = createHash('sha256')
    .update(readFileSync(src))
    .update(JSON.stringify([e.device, e.transform ?? null, SETTINGS]))
    .digest('hex');
  nextState[e.file] = key;
  if (!force && state[e.file] === key && existsSync(out)) {
    skipped++;
    continue;
  }
  mkdirSync(dirname(out), { recursive: true });
  await render(e, src, out);
  built++;
  console.log(`built ${e.file}  (${(statSync(out).size / 1024).toFixed(0)} KB)`);
}

// Remove WebP files the manifest no longer lists.
const wanted = new Set(entries.map((e) => join(publicDir, e.file)));
let removed = 0;
function prune(dir: string) {
  if (!existsSync(dir)) return;
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) {
      prune(p);
      if (readdirSync(p).length === 0) rmSync(p, { recursive: true });
    } else if (d.name.endsWith('.webp') && !wanted.has(p)) {
      rmSync(p);
      removed++;
      console.log(`removed ${relative(publicDir, p)}`);
    }
  }
}
prune(outDir);

async function imageSize(file: string): Promise<[number, number]> {
  if (hasMagick) {
    const r = spawnSync('magick', ['identify', '-format', '%w %h', file], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`magick identify failed for ${file}`);
    const [w, h] = r.stdout.trim().split(' ').map(Number);
    return [w, h];
  }
  const { width, height } = await sharp!(readFileSync(file)).metadata();
  return [width, height];
}

// Intrinsic sizes for <Screenshot> (src/components/docs-ui.tsx), so pages don't shift as images load.
const sizes: Record<string, [number, number]> = {};
for (const e of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
  sizes[e.file] = await imageSize(join(publicDir, e.file));
}
writeFileSync(sizesFile, JSON.stringify(sizes, null, 2) + '\n');

mkdirSync(dirname(stateFile), { recursive: true });
writeFileSync(stateFile, JSON.stringify(nextState, null, 2) + '\n');
console.log(
  `screenshots: ${built} built, ${skipped} unchanged, ${removed} removed (${hasMagick ? 'ImageMagick' : 'sharp'}; source ${marketingDir})`,
);
