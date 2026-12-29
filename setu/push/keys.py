"""The site's VAPID key pair: made once, and replaced only by an explicit reset."""

import base64
import hashlib
from typing import NamedTuple

import frappe
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from frappe.utils.password import get_decrypted_password

from setu.envision.doctype.envision_push_device.envision_push_device import PUSH_DEVICE
from setu.envision.doctype.envision_push_settings.envision_push_settings import PUSH_SETTINGS


class PushKeys(NamedTuple):
	"""Raw base64url without padding: the private scalar is 32 bytes, the public
	point 65, as browsers take it for ``applicationServerKey``."""

	public: str
	private: str


def b64url(data: bytes) -> str:
	return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def b64url_decode(value: str) -> bytes:
	return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def raw_public_key(key: ec.EllipticCurvePublicKey) -> bytes:
	return key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


def private_key(raw: str) -> ec.EllipticCurvePrivateKey:
	"""Raises ValueError when ``raw`` is not a P-256 private key."""
	return ec.derive_private_key(int.from_bytes(b64url_decode(raw)), ec.SECP256R1())


def site_binding() -> str:
	"""This site and database. A restored copy under another site or database
	name differs, so it never notifies the original's users."""
	return hashlib.sha256(f"{frappe.local.site}:{frappe.conf.db_name}".encode()).hexdigest()


def reset_lock(timeout: int = 60, blocking_timeout: int = 10):
	return frappe.cache.lock(
		frappe.cache.make_key("envision:push:reset"),
		timeout=timeout,
		blocking_timeout=blocking_timeout,
	)


def ensure_keys() -> None:
	"""after_install and after_migrate: a first pair, so push works without any
	setup. A pair that this site cannot use is left for an administrator."""
	if frappe.get_single(PUSH_SETTINGS).public_key:
		return
	messages = len(frappe.local.message_log)
	frappe.db.savepoint("envision_push_keys")
	try:
		_store_new_pair()
	except Exception as exc:
		# Such as an unusable encryption_key in site_config.json. Push stays
		# paused; the install or migration must not fail for it.
		frappe.db.rollback(save_point="envision_push_keys")
		del frappe.local.message_log[messages:]
		frappe.logger("envision.push").warning("Push keys not created: %s", type(exc).__name__)


def push_keys() -> PushKeys | None:
	"""The pair to subscribe and send with. None pauses push: there is no pair,
	it belongs to another site, or it cannot be decrypted here."""
	settings = frappe.get_single(PUSH_SETTINGS)
	if not settings.public_key or settings.site_binding != site_binding():
		return None
	private = _stored_private_key()
	if not private:
		return None
	try:
		matches = b64url(raw_public_key(private_key(private).public_key())) == settings.public_key
	except ValueError:
		return None
	return PushKeys(settings.public_key, private) if matches else None


def reset_keys() -> None:
	"""A new pair owned by this site. Subscriptions are tied to the old public
	key, so every device goes and has to be turned on again.

	The caller has checked the user may do this. Commits before the lock is
	released, so the next holder sees the committed pair."""
	with reset_lock():
		_store_new_pair()
		frappe.db.delete(PUSH_DEVICE)
		frappe.db.commit()  # nosemgrep: frappe-manual-commit


def _store_new_pair() -> None:
	key = ec.generate_private_key(ec.SECP256R1())
	settings = frappe.get_single(PUSH_SETTINGS)
	settings.update(
		{
			"public_key": b64url(raw_public_key(key.public_key())),
			"private_key": b64url(key.private_numbers().private_value.to_bytes(32)),
			"site_binding": site_binding(),
		}
	)
	settings.save(ignore_permissions=True)


def _stored_private_key() -> str | None:
	"""Frappe reports a failed decryption as a message to the user even when it
	does not raise. Here it is an expected state that Settings explains."""
	messages = len(frappe.local.message_log)
	try:
		return get_decrypted_password(PUSH_SETTINGS, PUSH_SETTINGS, "private_key", raise_exception=False)
	except ValueError:
		# encryption_key in site_config.json is not a Fernet key at all.
		return None
	finally:
		del frappe.local.message_log[messages:]
