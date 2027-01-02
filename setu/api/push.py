"""Browser push notifications: the service worker, this device, and the site's keys."""

from pathlib import Path
from typing import Literal, TypedDict

import frappe
from frappe import _
from werkzeug.wrappers import Response

import setu
from setu.access import envision_endpoint, is_envision_admin
from setu.github.clock import site_iso
from setu.push import client, devices, keys

WORKER_PATH = Path(setu.__file__).parent / "push" / "service_worker.js"


class PushDevice(TypedDict):
	name: str
	label: str
	# ISO with its offset, for the browser to show in its own time zone.
	last_seen: str | None


class PushState(TypedDict):
	# Paused: this site cannot use its keys until an administrator resets push.
	status: Literal["ready", "paused"]
	public_key: str | None
	can_manage: bool
	devices: list[PushDevice]


class RegisteredDevice(TypedDict):
	device: str


@frappe.whitelist(allow_guest=True, methods=["GET"])  # nosemgrep: guest-whitelisted-method
@envision_endpoint("public")
def service_worker() -> Response:
	"""The worker's script. A worker under /assets could only control /assets,
	and bench's nginx would cache it for a year."""
	response = Response(WORKER_PATH.read_bytes(), content_type="text/javascript; charset=utf-8")
	response.headers["Service-Worker-Allowed"] = "/envision"
	# "public" stops Frappe from setting cookies here. Safari fetches a worker
	# without the session's cookies, so Guest ones would sign the user out.
	response.headers["Cache-Control"] = "public, no-cache"
	response.headers["X-Content-Type-Options"] = "nosniff"
	return response


@frappe.whitelist(methods=["GET"])
@envision_endpoint("user")
def get_state() -> PushState:
	return push_state()


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def register_device(
	endpoint: str, p256dh: str, auth: str, public_key: str, replaces: str | None = None
) -> RegisteredDevice:
	"""Turn on, or refresh, notifications in the calling browser. ``replaces``
	is the endpoint it had before, when the browser gave it a new one.
	``public_key`` is the site's key it subscribed with: after a reset the push
	service would refuse everything sent to one made for the old key."""
	pair = keys.push_keys()
	if not pair:
		frappe.throw(
			_(
				"Notifications are paused on this site. Ask an Envision Administrator to reset them in Settings."
			)
		)
	if public_key != pair.public:
		frappe.throw(_("Notifications were reset on this site. Try again."))
	try:
		name = devices.register(
			frappe.session.user,
			endpoint,
			p256dh,
			auth,
			frappe.get_request_header("User-Agent") or "",
			replaces,
		)
	except client.UnknownPushServiceError:
		frappe.throw(
			_("Envision doesn't support this browser's notification service. Try another browser."),
			client.InvalidSubscriptionError,
		)
	except client.InvalidSubscriptionError:
		frappe.throw(_("Envision can't send notifications to this browser."), client.InvalidSubscriptionError)
	devices.remember_in_browser(name)
	return {"device": name}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def remove_device(device: str) -> dict:
	devices.remove(frappe.session.user, device)
	return {}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("authenticated")
def release_device(endpoint: str, auth: str) -> dict:
	"""End push in the calling browser, also when someone else turned it on
	there. Also for users who lost access to Envision. The answer never tells
	whether there was a device."""
	devices.release(endpoint, auth)
	return {}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("admin")
def reset_push() -> PushState:
	"""New keys for this site, which turns notifications off on every device."""
	keys.reset_keys()
	return push_state()


def push_state() -> PushState:
	user = frappe.session.user
	pair = keys.push_keys()
	return {
		"status": "ready" if pair else "paused",
		"public_key": pair.public if pair else None,
		"can_manage": is_envision_admin(user),
		"devices": [
			{
				"name": device.name,
				"label": device.label or _("Unknown browser"),
				"last_seen": site_iso(device.last_seen),
			}
			for device in devices.user_devices(user)
		],
	}
