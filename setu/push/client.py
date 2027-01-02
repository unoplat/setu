"""Sends one Web Push message to one browser (RFC 8030, 8291 and 8292).

The endpoint comes from the browser, so it is untrusted: the server only ever
posts to the known push services. Endpoints, keys, tokens and payloads are
never logged; whoever has them can reach the user's device.
"""

import base64
import binascii
import hashlib
import json
import re
import time
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any, Literal, NamedTuple
from urllib.parse import urlsplit

import frappe
import jwt
import requests
from cryptography.hazmat.primitives.asymmetric import ec

from setu.push.keys import PushKeys, b64url_decode, private_key, push_keys

SendResult = Literal["sent", "gone", "retry", "rejected"]

# Only trust providers shipped with the app. Subdomain rules require a label
# boundary and never include the parent itself.
_PROVIDERS = json.loads(Path(__file__).with_name("providers.json").read_text(encoding="utf-8"))
PUSH_HOSTS = {host: name for name, rules in _PROVIDERS.items() for host in rules.get("hosts", ())}
PUSH_DOMAINS = {
	rules["subdomains_of"]: name for name, rules in _PROVIDERS.items() if "subdomains_of" in rules
}
# Matched whole, and on the raw text, so that no URL parser's leniency about
# userinfo, backslashes or control characters can make the host mean another one.
# Browsers always give the host in lower case.
ENDPOINT_RE = re.compile(r"https://([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::443)?/[!-~]*")
MAX_ENDPOINT_LENGTH = 4096

TIMEOUT = (5, 10)
# A day: later than that the Inbox tells it better.
TTL_SECONDS = 86400
# Push services accept 4096 bytes encrypted; Apple counts more strictly.
MAX_PAYLOAD_BYTES = 3000
# After this many failed connections to a service, each message gets one attempt
# until this long without one: a server that cannot reach it must not tie up its
# workers with retries.
UNREACHABLE_AFTER = 3
UNREACHABLE_SECONDS = 300
# Longer than this is not worth holding a background worker for.
MAX_RETRY_AFTER_SECONDS = 30
MAX_ERROR_BYTES = 2048

# Services refuse a token that expires more than 24 hours ahead, and Apple one
# that is renewed too often.
TOKEN_LIFETIME = 12 * 3600
TOKEN_CACHE_SECONDS = 6 * 3600
FALLBACK_CONTACT = "https://github.com/unoplat/setu"

TOPIC_RE = re.compile(r"[A-Za-z0-9_-]{1,32}")
REASON_RE = re.compile(r"[A-Za-z0-9_ .-]{1,80}")


class InvalidSubscriptionError(frappe.ValidationError):
	"""The browser's subscription is not one this server will send to."""


class UnknownPushServiceError(InvalidSubscriptionError):
	"""The subscription points to a service not in providers.json."""


class DeviceKeys(NamedTuple):
	"""What a browser's ``PushSubscription`` holds."""

	endpoint: str
	p256dh: str
	auth: str


def _provider(host: str) -> str | None:
	if host in PUSH_HOSTS:
		return PUSH_HOSTS[host]
	for domain, name in PUSH_DOMAINS.items():
		if host.endswith(f".{domain}"):
			return name
	return None


def validate_endpoint(url: str) -> str:
	"""``url`` when it is a known push service's, on save and again on send."""
	match = ENDPOINT_RE.fullmatch(url) if isinstance(url, str) and len(url) <= MAX_ENDPOINT_LENGTH else None
	if not match or "#" in url or "\\" in url:
		raise InvalidSubscriptionError("Invalid push endpoint")
	host = match[1]
	if _provider(host) is None:
		raise UnknownPushServiceError("Unknown push service")
	return url


def validate_keys(p256dh: str, auth: str) -> tuple[bytes, bytes]:
	"""The browser's public key and secret, decoded."""
	point = _strict_b64url(p256dh, 65)
	secret = _strict_b64url(auth, 16)
	try:
		# 65 bytes is the uncompressed form; loading checks it is on the curve.
		ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), point)
	except ValueError:
		raise InvalidSubscriptionError("Invalid push key") from None
	return point, secret


def send(
	device: DeviceKeys,
	payload: dict[str, Any],
	*,
	urgency: Literal["normal", "high"],
	topic: str,
) -> SendResult:
	"""One attempt. ``retry`` is for a failure where the service most likely did
	not take the message, so trying again should not show it twice."""
	# Imported here: the sign-out hook loads this module, and must work on a site
	# whose new code arrived before its packages were installed.
	import http_ece

	keys = push_keys()
	if not keys:
		return "rejected"
	try:
		endpoint = validate_endpoint(device.endpoint)
		point, secret = validate_keys(device.p256dh, device.auth)
	except InvalidSubscriptionError:
		_logger().warning("Push not sent: the stored subscription is invalid")
		return "rejected"
	host = urlsplit(endpoint).hostname or ""
	data = encode_payload(payload)
	if data is None:
		_logger().warning("Push not sent: host=%s the payload is too large", host)
		return "rejected"

	headers = {
		"Authorization": f"vapid t={_vapid_token(host, keys)}, k={keys.public}",
		"Content-Encoding": "aes128gcm",
		"Content-Type": "application/octet-stream",
		"TTL": str(TTL_SECONDS),
		"Urgency": urgency,
		"Topic": _topic(topic),
	}
	body = http_ece.encrypt(
		data,
		private_key=ec.generate_private_key(ec.SECP256R1()),
		dh=point,
		auth_secret=secret,
		version="aes128gcm",
	)

	try:
		# Streamed, so the status is known before the body is read: a body that
		# stalls or never ends cannot turn an accepted message into a retry.
		with requests.post(
			endpoint, data=body, headers=headers, timeout=TIMEOUT, allow_redirects=False, stream=True
		) as response:
			return _result(host, response)
	except requests.ConnectionError as exc:  # includes a connect timeout
		_logger().warning("Push failed: host=%s error=%s", host, type(exc).__name__)
		return "retry" if _worth_retrying(host) else "rejected"
	except requests.RequestException as exc:
		# A read timeout may follow an accepted message.
		_logger().warning("Push failed: host=%s error=%s", host, type(exc).__name__)
		return "rejected"


def encode_payload(payload: dict[str, Any]) -> bytes | None:
	"""``payload`` as JSON within MAX_PAYLOAD_BYTES, shortening its body and
	then its title. None when the rest alone is too large."""
	data = _json(payload)
	for field in ("body", "title"):
		if len(data) <= MAX_PAYLOAD_BYTES:
			break
		text = payload.get(field)
		if not isinstance(text, str):
			continue
		# How many characters fit: they differ in bytes, and in JSON escapes.
		low, high = 0, len(text)
		while low < high:
			middle = (low + high + 1) // 2
			if len(_json({**payload, field: _shorten(text, middle)})) <= MAX_PAYLOAD_BYTES:
				low = middle
			else:
				high = middle - 1
		payload = {**payload, field: _shorten(text, low)}
		data = _json(payload)
	return data if len(data) <= MAX_PAYLOAD_BYTES else None


def _shorten(text: str, length: int) -> str:
	return f"{text[:length].rstrip()}…" if length else ""


def _json(payload: dict[str, Any]) -> bytes:
	return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8", "replace")


def _strict_b64url(value: str, length: int) -> bytes:
	"""``value`` decoded, when it is the one unpadded base64url form of
	``length`` bytes. Python's decoder skips characters it does not know."""
	if isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,100}", value):
		try:
			data = b64url_decode(value)
		except binascii.Error:
			data = b""
		if len(data) == length and base64.urlsafe_b64encode(data).rstrip(b"=") == value.encode():
			return data
	raise InvalidSubscriptionError("Invalid push key")


def _topic(topic: str) -> str:
	"""A topic may have only 32 base64url characters; a longer one still has to
	replace its own earlier message."""
	return topic if TOPIC_RE.fullmatch(topic) else hashlib.sha256(topic.encode()).hexdigest()[:32]


def _vapid_token(host: str, keys: PushKeys) -> str:
	"""The signed token for one push service, reused for hours."""
	audience = f"https://{host}"
	digest = hashlib.sha256(f"{audience}|{keys.public}".encode()).hexdigest()
	cache_key = f"envision:push:vapid:{digest}"
	token = frappe.cache.get_value(cache_key, expires=True)
	if not token:
		token = jwt.encode(
			{"aud": audience, "exp": int(time.time()) + TOKEN_LIFETIME, "sub": _contact()},
			private_key(keys.private),
			algorithm="ES256",
		)
		frappe.cache.set_value(cache_key, token, expires_in_sec=TOKEN_CACHE_SECONDS)
	return token


def _worth_retrying(host: str) -> bool:
	"""Counts a failed connection. False once there were several lately: one or
	two may be a blip, more is a service this server cannot reach."""
	cache_key = f"envision:push:unreachable:{host}"
	failures = frappe.cache.get_value(cache_key, expires=True) or 0
	frappe.cache.set_value(cache_key, failures + 1, expires_in_sec=UNREACHABLE_SECONDS)
	return failures < UNREACHABLE_AFTER


def _contact() -> str:
	"""Who a push service can reach about this site's messages. Only the
	configured address: a request's Host header is not to be trusted, and jobs
	have none. Apple refuses contacts such as https://localhost."""
	host_name = frappe.conf.get("host_name")
	try:
		parsed = urlsplit(host_name if isinstance(host_name, str) else "")
		host = parsed.hostname or ""
	except ValueError:
		return FALLBACK_CONTACT
	if parsed.scheme != "https" or "." not in host or host.endswith((".localhost", ".local")):
		return FALLBACK_CONTACT
	return f"https://{host}"


def _result(host: str, response: requests.Response) -> SendResult:
	status = response.status_code or 0
	if 200 <= status < 300:
		return "sent"
	if status in (404, 410):
		return "gone"
	reason = _reason(response)
	if reason == "VapidPkHashMismatch":
		# Apple: subscribed with a key this site no longer has.
		return "gone"
	_logger().warning("Push refused: host=%s status=%s reason=%s", host, status, reason)
	# Edge answers 406 when it throttles.
	temporary = status == 429 or status >= 500 or (status == 406 and _provider(host) == "microsoft")
	if temporary and _retry_after(response) <= MAX_RETRY_AFTER_SECONDS:
		return "retry"
	return "rejected"


def _reason(response: requests.Response) -> str | None:
	"""The service's error code. Anything longer may repeat what was sent."""
	try:
		body = json.loads(next(response.iter_content(MAX_ERROR_BYTES), b""))
	except requests.RequestException, ValueError:
		return None
	reason = body.get("reason") if isinstance(body, dict) else None
	return reason if isinstance(reason, str) and REASON_RE.fullmatch(reason) else None


def _retry_after(response: requests.Response) -> float:
	"""Seconds the service asks to wait, given as a number or a date; 0 without one."""
	value = (response.headers.get("Retry-After") or "").strip()
	if re.fullmatch(r"[0-9]{1,10}", value):
		return int(value)
	try:
		at = parsedate_to_datetime(value)
	except ValueError:
		return 0
	return ((at if at.tzinfo else at.replace(tzinfo=UTC)) - datetime.now(UTC)).total_seconds()


def _logger():
	return frappe.logger("envision.push")
