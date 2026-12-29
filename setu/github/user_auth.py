"""Optional GitHub App user authorization. Never use an installation token here."""

import base64
import hashlib
import re
import secrets
import time
from urllib.parse import unquote, urlencode

import frappe
import httpx

from setu.github import client, connection
from setu.github.client import GitHubError

CREDENTIAL = "Envision GitHub User Token"
SETTINGS_PATH = "/envision/settings"
RECONNECT = "Connect your GitHub account again to review pull requests."
REFRESH_MARGIN = 60


def _user() -> str:
	user = frappe.session.user
	if not user or user == "Guest":
		raise GitHubError("Sign in to Envision before connecting GitHub.")
	return user


def _session() -> str:
	_user()
	if not frappe.session.sid or frappe.session.sid == "Guest":
		raise GitHubError("Start the connection in your signed-in browser.")
	return hashlib.sha256(frappe.session.sid.encode()).hexdigest()


def _app():
	app = connection.require_current_site()
	if not app.client_id or not app.client_secret or not frappe.db.table_exists(CREDENTIAL):
		raise GitHubError(
			"Ask an Envision Administrator to configure GitHub account authorization for this site."
		)
	return app


def _credential(*, lock=False):
	user = _user()
	if not frappe.db.table_exists(CREDENTIAL):
		return None
	name = frappe.db.get_value(CREDENTIAL, {"user": user}, for_update=lock)
	return frappe.get_doc(CREDENTIAL, name, for_update=lock) if name else None


def status() -> dict:
	"""Local state only. GitHub still authorizes every private request."""
	doc = _credential()
	try:
		app = _app()
	except GitHubError:
		return {"available": False, "connected": False, "login": doc.github_login if doc else None}
	valid = bool(doc and doc.client_id == app.client_id)
	if valid and doc.access_expires_at and doc.access_expires_at <= time.time() + REFRESH_MARGIN:
		valid = bool(doc.refresh_token and doc.refresh_expires_at > time.time())
	return {"available": True, "connected": valid, "login": doc.github_login if doc else None}


def _return_path(path: str) -> str:
	# Keep only a local Envision path. No origin, query, fragment or traversal.
	if len(path) <= 2048 and re.fullmatch(r"/envision(?:/[^\\?#\s]*)?", path):
		decoded = unquote(path)
		if "\\" not in decoded and ".." not in decoded.split("/") and decoded.isprintable():
			return path
	return SETTINGS_PATH


def start(return_to: str) -> str:
	app = _app()
	doc = _credential()
	verifier = secrets.token_urlsafe(32)
	challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
	state = connection.new_state(
		"user",
		ttl=600,
		session=_session(),
		credential=doc.name if doc else None,
		client_id=app.client_id,
		verifier=verifier,
		return_to=_return_path(return_to),
	)
	params = {
		"client_id": app.client_id,
		"redirect_uri": connection.public_url() + connection.USER_CALLBACK,
		"state": state,
		"code_challenge": challenge,
		"code_challenge_method": "S256",
	}
	return f"https://github.com/login/oauth/authorize?{urlencode(params)}"


def _secret(app) -> str:
	secret = app.get_password("client_secret", raise_exception=False)
	if not secret:
		raise GitHubError("The GitHub App client secret is missing. Contact an Envision Administrator.")
	return secret


def _exchange(app, **params) -> dict:
	# GitHub also returns OAuth errors in 200 responses. Never surface the body,
	# request (contains the client secret), or a chained transport exception.
	try:
		response = httpx.post(
			"https://github.com/login/oauth/access_token",
			data={"client_id": app.client_id, "client_secret": _secret(app), **params},
			headers={"Accept": "application/json"},
			timeout=client.TIMEOUT,
		)
		response.raise_for_status()
		data = response.json()
	except httpx.HTTPError, ValueError:
		raise GitHubError(client.UNREACHABLE) from None
	if (
		not isinstance(data, dict)
		or not isinstance(data.get("access_token"), str)
		or not data["access_token"]
	):
		raise GitHubError(RECONNECT)
	# Apps may have token expiration disabled. Otherwise GitHub rotates BOTH
	# tokens, and each expiry is measured from this exchange.
	now = time.time()
	access_ttl = data.get("expires_in")
	refresh_ttl = data.get("refresh_token_expires_in")
	if access_ttl is not None and not (
		isinstance(access_ttl, int)
		and access_ttl > 0
		and isinstance(data.get("refresh_token"), str)
		and data["refresh_token"]
		and isinstance(refresh_ttl, int)
		and refresh_ttl > 0
	):
		raise GitHubError(client.INVALID)
	return {
		"access_token": data["access_token"],
		"access_expires_at": now + access_ttl if access_ttl else 0,
		"refresh_token": data["refresh_token"] if access_ttl else None,
		"refresh_expires_at": now + refresh_ttl if access_ttl else 0,
	}


def callback(code=None, state=None, **kwargs) -> None:
	"""Require the signed-in Envision session that started this connection."""
	path = SETTINGS_PATH
	frappe.local.response_headers.update({"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
	try:
		context = connection.take_state(state, "user")
		if context["session"] != _session():
			raise GitHubError(RECONNECT)
		path = context["return_to"]
		app = _app()
		if app.client_id != context["client_id"] or not re.fullmatch(r"[A-Za-z0-9_-]{1,200}", code or ""):
			raise GitHubError(RECONNECT)
		tokens = _exchange(
			app,
			code=code,
			code_verifier=context["verifier"],
			redirect_uri=connection.public_url() + connection.USER_CALLBACK,
		)
		response = httpx.get(
			"https://api.github.com/user",
			headers={
				"Authorization": f"Bearer {tokens['access_token']}",
				"X-GitHub-Api-Version": client.API_VERSION,
			},
			timeout=client.TIMEOUT,
		)
		response.raise_for_status()
		identity = response.json()
		github_id = str(identity["id"])
		if not github_id.isdecimal() or not identity["login"]:
			raise GitHubError(client.INVALID)
		# The app might have been disconnected while GitHub was answering.
		current = frappe.db.get_singles_dict(client.SETTINGS, for_update=True)
		if current.get("client_id") != app.client_id or current.get("site_binding") != app.site_binding:
			raise GitHubError(RECONNECT)
		doc = _credential(lock=True)
		# A disconnect cancels any pending reconnect. Switching identities
		# likewise requires an explicit disconnect followed by a fresh start.
		if (doc.name if doc else None) != context["credential"] or (doc and doc.github_id != github_id):
			raise GitHubError(RECONNECT)
		doc = doc or frappe.new_doc(CREDENTIAL)
		doc.update(
			{
				"user": _user(),
				"client_id": app.client_id,
				"github_id": github_id,
				"github_login": identity["login"],
				**tokens,
			}
		)
		doc.save(ignore_permissions=True)
		frappe.db.commit()  # nosemgrep: frappe-manual-commit -- GET callback
	except Exception:
		# Neither the one-time code nor a response body belongs in an error log.
		frappe.db.rollback()
		path += "?github_account=failed"
	if path.split("?", 1)[0] == SETTINGS_PATH:
		path += ("&" if "?" in path else "?") + "tab=github"
	frappe.local.response.update({"type": "redirect", "location": path, "http_status_code": 303})


def _unexpired(doc) -> bool:
	return not doc.access_expires_at or doc.access_expires_at > time.time() + REFRESH_MARGIN


def _saved_token(doc) -> str:
	token = doc.get_password("access_token", raise_exception=False)
	if not token:
		raise GitHubError(RECONNECT)
	return token


def access_token() -> tuple[str, str]:
	"""Call before any local writes. A refresh must survive a later failed review."""
	app = _app()
	doc = _credential()
	if not doc or doc.client_id != app.client_id:
		raise GitHubError(RECONNECT)
	if _unexpired(doc):
		return _saved_token(doc), doc.github_id

	# A refresh token works once. A concurrent rotation/disconnect can be newer
	# than this transaction's snapshot (including its encrypted password rows).
	if frappe.db.get_value(CREDENTIAL, doc.name, "modified", for_update=True) != doc.modified:
		# Usually a page's parallel request, which has just refreshed it. Nothing
		# is written yet, so start a new snapshot and use that token.
		frappe.db.rollback()
		renewed = _credential()
		if (
			renewed
			and renewed.client_id == app.client_id
			and renewed.github_id == doc.github_id
			and _unexpired(renewed)
		):
			return _saved_token(renewed), renewed.github_id
		raise GitHubError("Your GitHub connection changed. Try again.")
	refresh = doc.get_password("refresh_token", raise_exception=False)
	if not refresh or doc.refresh_expires_at <= time.time():
		raise GitHubError(RECONNECT)
	tokens = _exchange(app, grant_type="refresh_token", refresh_token=refresh)
	doc.update(tokens)
	doc.save(ignore_permissions=True)
	frappe.db.commit()  # nosemgrep: frappe-manual-commit -- the previous refresh token is already invalid
	return tokens["access_token"], doc.github_id


def disconnect() -> bool:
	"""Always forget local secrets. Best effort: revoke just this token, not the app grant."""
	doc = _credential(lock=True)
	if not doc:
		return True
	revoked = False
	try:
		app = _app()
		token = doc.get_password("access_token", raise_exception=False)
		if token and app.client_id == doc.client_id:
			response = httpx.request(
				"DELETE",
				f"https://api.github.com/applications/{app.client_id}/token",
				auth=(app.client_id, _secret(app)),
				json={"access_token": token},
				timeout=5,
			)
			revoked = response.status_code == 204
	except GitHubError, httpx.HTTPError:
		pass
	frappe.delete_doc(CREDENTIAL, doc.name, ignore_permissions=True, delete_permanently=True)
	return revoked


def on_user_trash(doc, method=None) -> None:
	if frappe.db.table_exists(CREDENTIAL):
		name = frappe.db.get_value(CREDENTIAL, {"user": doc.name}, for_update=True)
		if name:
			frappe.delete_doc(CREDENTIAL, name, ignore_permissions=True, delete_permanently=True)


def clear_credentials() -> None:
	"""Site App disconnect: bulk deletes bypass Frappe's Password cleanup."""
	if frappe.db.table_exists(CREDENTIAL):
		frappe.db.delete(CREDENTIAL)
		frappe.db.delete("__Auth", {"doctype": CREDENTIAL})
