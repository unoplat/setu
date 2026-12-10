"""Release notes and update check for Envision's What's new dialog.

Two sources, merged by version:

- The ``CHANGELOG.md`` shipped with the app (release-please writes it on each
  stable release). Always available, so the dialog works offline and without
  the GitHub integration.
- The public GitHub Releases of ``unoplat/setu``, read without a token. This is
  the only way to learn about releases newer than the installed app. The
  answer is cached per site; when GitHub cannot be reached the dialog falls
  back to the bundled notes and reports no update.

A development build (``0.10.0-dev.9``) is compared by its base version, so it
counts as having that release.
"""

from __future__ import annotations

import os
import re
from typing import Any, TypedDict

import frappe
import requests
from packaging.version import InvalidVersion, Version

import setu

RELEASES_URL = "https://api.github.com/repos/unoplat/setu/releases"
RELEASES_PAGE_URL = "https://github.com/unoplat/setu/releases"
CACHE_KEY = "envision:whats-new:github-releases"
CACHE_TTL_SECONDS = 6 * 60 * 60
FAILURE_TTL_SECONDS = 30 * 60
TIMEOUT_SECONDS = (3.0, 5.0)
MAX_RELEASES = 12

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


def _parse_version(value: str | None) -> Version | None:
	if not value:
		return None
	try:
		return Version(value.strip().lstrip("v"))
	except InvalidVersion:
		return None


def _base(version: Version) -> Version:
	"""A development build counts as the release it leads to."""
	return Version(version.base_version)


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


def parse_changelog(markdown: str) -> list[Release]:
	"""Parse release-please Markdown (a whole CHANGELOG or one release body)."""
	releases: list[Release] = []
	current: Release | None = None
	kind: str | None = None
	for raw in markdown.splitlines():
		line = raw.rstrip()
		heading = _RELEASE_HEADING_RE.match(line)
		if heading:
			current = {
				"version": heading.group("version"),
				"date": heading.group("date"),
				"url": None,
				"items": [],
			}
			releases.append(current)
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
	return releases


def bundled_releases() -> list[Release]:
	path = os.path.join(frappe.get_app_path("setu"), "..", "CHANGELOG.md")
	try:
		with open(path, encoding="utf-8") as handle:  # nosemgrep: frappe-security-file-traversal
			return parse_changelog(handle.read())
	except OSError:
		return []


def _fetch_github_releases() -> list[Release] | None:
	try:
		response = requests.get(
			RELEASES_URL,
			params={"per_page": 30},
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
		if not isinstance(entry, dict) or entry.get("draft") or entry.get("prerelease"):
			continue
		version = _parse_version(entry.get("tag_name"))
		if version is None or version.is_prerelease:
			continue
		parsed = parse_changelog(entry.get("body") or "")
		published = (entry.get("published_at") or "")[:10] or None
		releases.append(
			{
				"version": str(version),
				"date": parsed[0]["date"] if parsed and parsed[0]["date"] else published,
				"url": entry.get("html_url"),
				"items": parsed[0]["items"] if parsed else [],
			}
		)
	return releases


def github_releases() -> list[Release] | None:
	"""Stable GitHub releases, cached per site; None when GitHub can't be reached."""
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
	installed_base = _base(installed) if installed else None

	remote = github_releases()
	merged: dict[Version, Release] = {}
	for release in bundled_releases():
		version = _parse_version(release["version"])
		if version is not None and not version.is_prerelease:
			release["url"] = f"{RELEASES_PAGE_URL}/tag/v{version}"
			merged[version] = release
	for release in remote or []:
		version = _parse_version(release["version"])
		if version is not None:
			merged[version] = release

	ordered = sorted(merged.items(), key=lambda pair: pair[0], reverse=True)[:MAX_RELEASES]
	latest = ordered[0][0] if ordered else None
	# The newest release at or below the installed one is the one this site runs.
	current = next((v for v, _ in ordered if installed_base and v <= installed_base), None)

	releases = []
	for version, release in ordered:
		state = "older"
		if installed_base is not None and version > installed_base:
			state = "available"
		elif version == current:
			state = "installed"
		releases.append({**release, "version": str(version), "state": state})

	update_available = bool(
		remote is not None and latest is not None and installed_base is not None and latest > installed_base
	)
	return {
		"installed_version": installed_raw,
		"latest_version": str(latest) if latest else None,
		"update_available": update_available,
		"checked_github": remote is not None,
		"releases_url": RELEASES_PAGE_URL,
		"releases": releases,
	}
