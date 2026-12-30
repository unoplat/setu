import json

import frappe
from werkzeug.wrappers import Response

from setu.access import envision_endpoint

# Envision's Web App Manifest, so a phone or desktop browser can install
# /envision as its own app. The app stays online-only: its service worker
# (setu/push/service_worker.js) only shows push notifications, and is
# registered by frontend/src/lib/push-device.ts rather than from here.
#
# It is served from this endpoint rather than as a file under /assets: bench's
# nginx caches /assets for a year and has no MIME type for .webmanifest, which
# browsers reject under X-Content-Type-Options: nosniff. frontend/index.html
# links here, and `vp dev` proxies /api to Frappe, so both use the same URL.
#
# `id`, `start_url` and `scope` name /envision explicitly, without a trailing
# slash (bench's nginx redirects /envision/ to /envision), so the installed app
# stays separate from Desk and other Frappe apps on the same site.

ICONS_PATH = "/assets/setu/images"
# The light theme's --background in frontend/src/index.css.
BACKGROUND_COLOR = "#ffffff"


@frappe.whitelist(allow_guest=True, methods=["GET"])  # nosemgrep: guest-whitelisted-method
@envision_endpoint("public")
def get_manifest() -> Response:
	"""The Web App Manifest for Envision, as application/manifest+json."""
	manifest = {
		"id": "/envision",
		"name": "Envision",
		"short_name": "Envision",
		"description": "Project and Knowledge Management",
		"start_url": "/envision",
		"scope": "/envision",
		"display": "standalone",
		"theme_color": BACKGROUND_COLOR,
		"background_color": BACKGROUND_COLOR,
		"icons": [
			*(icon(f"envision-{size}.png", size, "any") for size in (192, 512)),
			*(icon(f"envision-maskable-{size}.png", size, "maskable") for size in (192, 512)),
		],
	}
	response = Response(
		json.dumps(manifest),
		content_type="application/manifest+json; charset=utf-8",
	)
	# Short enough that a change reaches installed apps within the hour.
	response.headers["Cache-Control"] = "public, max-age=3600"
	return response


def icon(filename: str, size: int, purpose: str) -> dict:
	return {
		"src": f"{ICONS_PATH}/{filename}",
		"sizes": f"{size}x{size}",
		"type": "image/png",
		"purpose": purpose,
	}
