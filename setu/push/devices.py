"""The browsers each user turned notifications on in."""

import hashlib
import hmac
import random
import re
import time
from datetime import datetime
from typing import NamedTuple

import frappe
from frappe.query_builder.utils import execute_query
from frappe.utils import now_datetime

from setu.envision.doctype.envision_push_device.envision_push_device import PUSH_DEVICE
from setu.push.client import validate_endpoint, validate_keys

MAX_DEVICES = 10

REGISTER_ATTEMPTS = 5

# Names this browser's device to the server, so a sign-out from anywhere on the
# site, Desk included, finds it. The session cannot: it may have been replaced
# since Envision was last opened. Browsers cap a cookie's life at 400 days, and
# every start of the app renews it.
DEVICE_COOKIE = "envision_push_device"
DEVICE_COOKIE_SECONDS = 400 * 24 * 3600

# Frappe's own sign-out endpoints, as the v1 API and `cmd` forms name them.
LOGOUT_COMMANDS = frozenset({"logout", "web_logout", "frappe.handler.logout", "frappe.handler.web_logout"})
# The v2 API sets no cmd.
LOGOUT_PATHS = frozenset(
	f"/api/v2/method/{name}" for name in ("logout", "frappe.handler.logout", "frappe.handler.web_logout")
)

# Most specific first: Chromium browsers also say Chrome and Safari.
BROWSERS = (
	("Edge", r"Edg(?:e|A|iOS)?/"),
	("Opera", r"OPR/|OPT/"),
	("Samsung Internet", r"SamsungBrowser/"),
	("Firefox", r"Firefox/|FxiOS/"),
	("Chrome", r"Chrome/|CriOS/"),
	("Safari", r"Safari/|iPhone|iPad"),  # An installed iOS app leaves out "Safari/".
)
SYSTEMS = (
	("iPhone", r"iPhone"),
	("iPad", r"iPad"),
	("Android", r"Android"),
	("Windows", r"Windows"),
	("ChromeOS", r"CrOS"),
	("Mac", r"Macintosh"),  # An iPad says this too.
	("Linux", r"Linux"),
)


class UserDevice(NamedTuple):
	name: str
	label: str | None
	last_seen: datetime | None


def register(
	user: str, endpoint: str, p256dh: str, auth: str, user_agent: str, replaces: str | None = None
) -> str:
	"""Turn on, or refresh, this browser for ``user``; returns the device's name.

	Several tabs of a browser may register at once when it reopens them. The
	database then refuses all but one, as a deadlock or as based on an old
	snapshot, so each is run again on a new one after a moment of its own: the
	caller's transaction must hold no other changes.
	"""
	validate_endpoint(endpoint)
	validate_keys(p256dh, auth)
	for attempt in range(1, REGISTER_ATTEMPTS):
		try:
			return _register(user, endpoint, p256dh, auth, user_agent, replaces)
		except Exception as exc:
			if not _is_conflict(exc):
				raise
		frappe.db.rollback()
		time.sleep(random.uniform(0, 0.05 * attempt))
	return _register(user, endpoint, p256dh, auth, user_agent, replaces)


def user_devices(user: str) -> list[UserDevice]:
	"""The user's devices, last used first."""
	rows = frappe.get_all(
		PUSH_DEVICE,
		filters={"user": user},
		fields=["name", "label", "last_seen"],
		order_by="last_seen desc, name asc",
		as_list=True,
	)
	return [UserDevice(*row) for row in rows]


def remove(user: str, name: str) -> None:
	"""Remove a device if it is the user's."""
	frappe.db.delete(PUSH_DEVICE, {"name": name, "user": user})


def release(endpoint: str, auth: str) -> None:
	"""Remove a browser's row whoever it belongs to, so a second user of that
	browser can end the first one's. The secret proves the caller has the
	subscription itself."""
	row = frappe.db.get_value(
		PUSH_DEVICE, {"endpoint_hash": endpoint_hash(endpoint)}, ["name", "auth"], as_dict=True
	)
	if row and hmac.compare_digest(row.auth.encode(), auth.encode()):
		frappe.db.delete(PUSH_DEVICE, {"name": row.name, "auth": row.auth})


def delete_gone(name: str) -> None:
	"""The push service no longer knows this device."""
	frappe.db.delete(PUSH_DEVICE, {"name": name})


def delete_user_devices(doc, method=None) -> None:
	frappe.db.delete(PUSH_DEVICE, {"user": doc.name})


def on_logout(login_manager) -> None:
	"""Signing out ends push on that browser. Never raises: it must not stop
	the sign-out, which runs on in this transaction.

	Frappe also calls this when someone disables or deletes a user, in *that*
	person's session, whose devices must stay. So the request has to be a
	sign-out itself.
	"""
	savepoint = None
	try:
		device = _cookie_device()
		if not device or not _is_logout_request() or frappe.flags.read_only:
			return
		frappe.db.savepoint("envision_push_logout")
		savepoint = "envision_push_logout"
		# Someone else's is not this user's to end. The cookie stays, so that its
		# owner's own sign-out here still can; registering again replaces it.
		remove(frappe.session.user, device)
	except Exception as exc:
		_recover_logout(savepoint, exc)


def endpoint_hash(endpoint: str) -> str:
	return hashlib.sha256(endpoint.encode("utf-8", "replace")).hexdigest()


def device_label(user_agent: str) -> str:
	"""As "Chrome on Android", as far as the User-Agent tells."""
	browser = next((name for name, pattern in BROWSERS if re.search(pattern, user_agent)), "Browser")
	system = next((name for name, pattern in SYSTEMS if re.search(pattern, user_agent)), None)
	return f"{browser} on {system}" if system else browser


def _register(user: str, endpoint: str, p256dh: str, auth: str, user_agent: str, replaces: str | None) -> str:
	digest = endpoint_hash(endpoint)
	now = now_datetime()
	values = {
		"user": user,
		"p256dh": p256dh,
		"auth": auth,
		"label": device_label(user_agent),
		"last_seen": now,
	}
	new = {
		"name": frappe.generate_hash(length=10),
		"endpoint": endpoint,
		"endpoint_hash": digest,
		"owner": user,
		"creation": now,
		"modified_by": user,
		"modified": now,
		**values,
	}
	# Inserted first and read after with a lock, so two requests for the same
	# browser cannot both find it missing.
	frappe.db.bulk_insert(PUSH_DEVICE, fields=list(new), values=[tuple(new.values())], ignore_duplicates=True)
	Device = frappe.qb.DocType(PUSH_DEVICE)
	rows = execute_query(
		frappe.qb.from_(Device).select(Device.name).where(Device.endpoint_hash == digest).for_update()
	)
	name: str = rows[0][0]
	if name != new["name"]:
		if frappe.db.get_value(PUSH_DEVICE, name, "user") != user:
			# A new device to this user: earlier snoozes are not pushed to it.
			values["creation"] = now
		frappe.db.set_value(PUSH_DEVICE, name, values)

	if replaces and replaces != endpoint:
		frappe.db.delete(PUSH_DEVICE, {"endpoint_hash": endpoint_hash(replaces), "user": user})
	others = [device.name for device in user_devices(user) if device.name != name]
	if surplus := others[MAX_DEVICES - 1 :]:
		frappe.db.delete(PUSH_DEVICE, {"name": ("in", surplus)})
	return name


def _is_conflict(exc: Exception) -> bool:
	"""A deadlock or, on both databases, a row changed since this transaction's
	snapshot. Frappe wraps MariaDB's as a deadlock but not Postgres's."""
	return isinstance(exc, frappe.QueryDeadlockError) or getattr(exc, "pgcode", None) == "40001"


def remember_in_browser(name: str) -> None:
	"""Have this browser name its device on later requests (``on_logout``)."""
	frappe.local.cookie_manager.set_cookie(DEVICE_COOKIE, name, max_age=DEVICE_COOKIE_SECONDS, httponly=True)


def _cookie_device() -> str | None:
	request = getattr(frappe.local, "request", None)
	return request.cookies.get(DEVICE_COOKIE) if request else None


def _is_logout_request() -> bool:
	request = getattr(frappe.local, "request", None)
	if not request:
		return False
	# Frappe runs cmd whatever the path, so it decides when there is one.
	if cmd := frappe.form_dict.get("cmd"):
		return cmd in LOGOUT_COMMANDS
	return request.path.rstrip("/") in LOGOUT_PATHS


def _recover_logout(savepoint: str | None, exc: Exception) -> None:
	"""Postgres refuses every further query after a failed one, so the sign-out
	needs the failure undone."""
	try:
		if savepoint:
			frappe.db.rollback(save_point=savepoint)
		frappe.logger("envision.push").warning("Push device kept after sign-out: %s", type(exc).__name__)
	except Exception:
		# The database is unreachable or already rolled everything back; the
		# sign-out finds out for itself.
		pass
