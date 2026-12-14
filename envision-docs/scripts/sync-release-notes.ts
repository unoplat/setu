import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

// Validate the proposed changelog on PRs to main and deploy the exact pushed
// commit. Other builds use the last fetched main, even offline.
const mainBuild =
  process.env.GITHUB_REF === 'refs/heads/main' || process.env.GITHUB_BASE_REF === 'main';
const ref = mainBuild ? 'HEAD:CHANGELOG.md' : 'refs/remotes/origin/main:CHANGELOG.md';
const changelog = execFileSync('git', ['show', ref], { encoding: 'utf8' });
const notes: string[] = [];
const seen = new Set<string>();
let stable = false;
let count = 0;

for (const line of changelog.split(/\r?\n/)) {
  // Start a fresh section even for a prerelease or Unreleased heading, so
  // its entries can never be appended to the previous stable release.
  if (line.startsWith('## ')) {
    const match = /^## \[v?(\d+\.\d+\.\d+)\]\((https:\/\/[^)]+)\) \((\d{4}-\d{2}-\d{2})\)$/.exec(
      line,
    );
    stable = match !== null;
    if (!match) {
      if (/^## \[?v?\d+\.\d+\.\d+(?:\]|\s|$)/.test(line)) {
        throw new Error(`Unexpected stable release heading in ${ref}: ${line}`);
      }
      continue;
    }
    const [, version, compareUrl, date] = match;
    count++;
    seen.clear();
    notes.push(`## v${version}`, '', `${date} · [Compare changes](${compareUrl})`);
    continue;
  }
  if (!stable) continue;

  if (line.startsWith('### ')) {
    // Keep the table of contents to one link per version.
    notes.push(`**${line.slice(4)}**`);
    seen.clear();
  } else if (/^[-*] /.test(line)) {
    // Merged and cherry-picked commits often have identical summaries.
    const entry = line.replace(/ \(\[[a-f0-9]+\]\(https:\/\/[^)]+\/commit\/[a-f0-9]+\)\)$/, '');
    if (!seen.has(entry)) notes.push(entry);
    seen.add(entry);
  } else {
    notes.push(line);
  }
}

if (!count) throw new Error(`No stable releases found in ${ref}`);
mkdirSync('.cache', { recursive: true });
writeFileSync('.cache/stable-releases.md', notes.join('\n').replace(/\n{3,}/g, '\n\n'));
console.log(`Included ${count} stable releases from ${ref}.`);
