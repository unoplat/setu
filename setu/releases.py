"""Release notes and update check for Envision's What's new dialog.

Two sources, merged by version:

- The ``CHANGELOG.md`` shipped with the app (release-please writes it on each
  stable release). Always available, so the dialog works offline and without
  the GitHub integration.
- The public GitHub Releases of ``unoplat/setu``, read without a token. This is
  the only way to learn about releases newer than the installed app. The
  answer is cached per site; when GitHub cannot be reached the dialog falls
  back to the bundled notes and reports no update.

Two channels, never mixed, so nightly and stable users aren't confused:

- A stable site (``0.10.0``) sees only stable releases: the bundled changelog
  plus GitHub's stable releases.
- A dev site (``0.10.0-dev.9``) sees only dev pre-releases, compared by full
  version (``dev.9`` < ``dev.10``). Their notes exist only on GitHub (the
  develop channel writes no CHANGELOG.md), so offline it shows none.

The payload stays small however long the changelog grows: every release newer
than the installed one, plus the last ``PAST_RELEASES`` at or below it, each
with at most ``MAX_ITEMS`` items. Everything older is on GitHub, which the
dialog links to.
"""

from __future__ import annotations

import os
import re
from collections.abc import Iterator
from typing import Any, TypedDict

import frappe
import requests
from packaging.version import InvalidVersion, Version

import setu

RELEASES_URL = "https://api.github.com/repos/unoplat/setu/releases"
RELEASES_PAGE_URL = "https://github.com/unoplat/setu/releases"
# Holds both channels; bump the suffix when the cached shape changes.
CACHE_KEY = "envision:whats-new:github-releases:v2"
CACHE_TTL_SECONDS = 6 * 60 * 60
FAILURE_TTL_SECONDS = 30 * 60
TIMEOUT_SECONDS = (3.0, 5.0)
# Releases at or below the installed one (the installed one included).
PAST_RELEASES = 5
# Newer releases are all shown, up to this safety cap.
MAX_AHEAD = 20
MAX_ITEMS = 10
# One page of GitHub releases; dev pre-releases share it, so take the most.
GITHUB_PAGE_SIZE = 100

# changelog section heading -> label shown in the dialog. Other sections
# (docs, refactoring, dependencies) don't change what people see.
SECTION_KINDS = {
	"Features": "new",
	"Bug Fixes": "fix",
	"Performance Improvements": "improved",
}

_RELEASE_HEADING_RE = re.compile(
	r"^##\s+\[?(?P<version>\d+\.\d+\.\d+[^\]\s)]*)\]?(?:\((?P<url>[^)]*)\))?\s*(?:\((?P<date>\d{4}-\d{2}-\d{2})\))?"
)
_SECTION_RE = re.compile(r"^###\s+(?P<title>.+?)\s*$")
_ITEM_RE = re.compile(r"^[*-]\s+(?P<body>.+)$")
_SCOPE_RE = re.compile(r"^\*\*(?P<scope>[^*:]+):\*\*\s*")
_COMMIT_LINK_RE = re.compile(r"\s*\(\[[0-9a-f]{6,40}\]\([^)]*\)\)\s*$")
_ISSUE_LINK_RE = re.compile(r",?\s*closes\s+\[#\d+\]\([^)]*\)", re.IGNORECASE)
_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")


class ReleaseItem(TypedDict):
	kind: str
	scope: str | None
	text: str


class Release(TypedDict):
	version: str
	date: str | None
	url: str | None
	items: list[ReleaseItem]
	more_items: int


def _parse_version(value: str | None) -> Version | None:
	if not value:
		return None
	try:
		return Version(value.strip().lstrip("v"))
	except InvalidVersion:
		return None


def _channel(version: Version) -> str:
	return "dev" if version.is_prerelease else "stable"


def _clean_item(body: str) -> tuple[str | None, str]:
	body = _COMMIT_LINK_RE.sub("", body)
	body = _ISSUE_LINK_RE.sub("", body)
	scope = None
	match = _SCOPE_RE.match(body)
	if match:
		scope = match.group("scope").strip()
		body = body[match.end() :]
	body = _MD_LINK_RE.sub(r"\1", body).replace("**", "").replace("`", "").strip()
	if body:
		body = body[0].upper() + body[1:]
	return scope, body


def iter_changelog(lines: Iterator[str]) -> Iterator[Release]:
	"""Yield releases from release-please Markdown, newest first, as they end.

	Lazy, so a caller that needs only the first few stops reading there.
	"""
	current: Release | None = None
	kind: str | None = None
	for raw in lines:
		line = raw.rstrip()
		heading = _RELEASE_HEADING_RE.match(line)
		if heading:
			if current is not None:
				yield current
			current = {
				"version": heading.group("version"),
				"date": heading.group("date"),
				"url": None,
				"items": [],
				"more_items": 0,
			}
			kind = None
			continue
		section = _SECTION_RE.match(line)
		if section:
			kind = SECTION_KINDS.get(section.group("title"))
			continue
		item = _ITEM_RE.match(line)
		if item and current is not None and kind is not None:
			scope, text = _clean_item(item.group("body"))
			if text:
				current["items"].append({"kind": kind, "scope": scope, "text": text})
	if current is not None:
		yield current


def parse_changelog(markdown: str) -> list[Release]:
	"""Parse release-please Markdown (a whole CHANGELOG or one release body)."""
	return list(iter_changelog(iter(markdown.splitlines())))


def bundled_releases(installed: Version | None) -> list[Release]:
	"""The newest releases of the shipped CHANGELOG.md, read only as far as needed.

	Stable releases only (the develop channel writes no changelog). Stops after
	``PAST_RELEASES`` of them at or below ``installed``.
	"""
	path = os.path.join(frappe.get_app_path("setu"), "..", "CHANGELOG.md")
	releases: list[Release] = []
	past = 0
	try:
		with open(path, encoding="utf-8") as handle:  # nosemgrep: frappe-security-file-traversal
			for release in iter_changelog(handle):
				version = _parse_version(release["version"])
				if version is None or version.is_prerelease:
					continue
				release["url"] = f"{RELEASES_PAGE_URL}/tag/v{release['version']}"
				releases.append(release)
				if installed is None or version <= installed:
					past += 1
					if past >= PAST_RELEASES:
						break
	except OSError:
		return []
	return releases


def _fetch_github_releases() -> list[Release] | None:
	try:
		response = requests.get(
			RELEASES_URL,
			params={"per_page": GITHUB_PAGE_SIZE},
			headers={
				"Accept": "application/vnd.github+json",
				"User-Agent": f"setu/{setu.__version__}",
			},
			timeout=TIMEOUT_SECONDS,
		)
		response.raise_for_status()
		payload = response.json()
	except requests.RequestException, ValueError:
		return None
	if not isinstance(payload, list):
		return None

	releases: list[Release] = []
	for entry in payload:
		if not isinstance(entry, dict) or entry.get("draft"):
			continue
		tag = (entry.get("tag_name") or "").strip().lstrip("v")
		version = _parse_version(tag)
		if version is None:
			continue
		parsed = parse_changelog(entry.get("body") or "")
		published = (entry.get("published_at") or "")[:10] or None
		releases.append(
			{
				# The tag as written (0.10.0-dev.9), not packaging's 0.10.0.dev9.
				"version": tag,
				"date": parsed[0]["date"] if parsed and parsed[0]["date"] else published,
				"url": entry.get("html_url"),
				"items": parsed[0]["items"] if parsed else [],
				"more_items": 0,
			}
		)
	return releases


def github_releases() -> list[Release] | None:
	"""GitHub releases of both channels, cached per site; None when unreachable."""
	cached = frappe.cache.get_value(CACHE_KEY)
	if isinstance(cached, dict):
		return cached.get("releases")
	releases = _fetch_github_releases()
	frappe.cache.set_value(
		CACHE_KEY,
		{"releases": releases},
		expires_in_sec=CACHE_TTL_SECONDS if releases is not None else FAILURE_TTL_SECONDS,
	)
	return releases


def get_whats_new() -> dict[str, Any]:
	installed_raw = setu.__version__
	installed = _parse_version(installed_raw)
	channel = _channel(installed) if installed else "stable"

	remote = github_releases()
	merged: dict[Version, Release] = {}
	if channel == "stable":
		for release in bundled_releases(installed):
			version = _parse_version(release["version"])
			if version is not None:
				merged[version] = release
	for release in remote or []:
		version = _parse_version(release["version"])
		if version is not None and _channel(version) == channel:
			merged[version] = release

	ordered = sorted(merged.items(), key=lambda pair: pair[0], reverse=True)
	latest = ordered[0] if ordered else None
	if installed is None:
		ahead, past = [], ordered
	else:
		ahead = [pair for pair in ordered if pair[0] > installed]
		past = [pair for pair in ordered if pair[0] <= installed]
	# Every newer release (capped), then the last few this site has.
	shown = ahead[-MAX_AHEAD:] + past[:PAST_RELEASES]
	# The newest release at or below the installed one is the one this site runs.
	current = past[0][0] if past and installed is not None else None

	releases = []
	for version, release in shown:
		state = "older"
		if installed is not None and version > installed:
			state = "available"
		elif version == current:
			state = "installed"
		items = release["items"]
		releases.append(
			{
				**release,
				"state": state,
				"items": items[:MAX_ITEMS],
				"more_items": max(len(items) - MAX_ITEMS, 0),
			}
		)

	update_available = bool(remote is not None and latest and installed is not None and latest[0] > installed)
	return {
		"installed_version": installed_raw,
		"channel": channel,
		"latest_version": latest[1]["version"] if latest else None,
		"update_available": update_available,
		"checked_github": remote is not None,
		"releases_url": RELEASES_PAGE_URL,
		# Older releases (or newer ones past the cap) live only on GitHub.
		"more_on_github": len(shown) < len(ordered) or len(past) >= PAST_RELEASES,
		"releases": releases,
	}
