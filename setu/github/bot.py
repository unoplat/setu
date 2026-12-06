"""The GitHub integration user that Task changes from GitHub are attributed to.

Changes from GitHub are saved as this user, not as whoever triggered the job,
and the GitHub actor is named in the Task's Activity. The user is disabled,
has no roles and no password, so nobody can sign in as it; saves made as it
pass ``ignore_permissions`` but still run every Task validation.
"""

from collections.abc import Iterator
from contextlib import contextmanager

import frappe
from frappe import _

# RFC 2606 reserved non-deliverable domain; Frappe v16.63+ rejects `.invalid`
# in `User.validate_email_domain`, whereas `.example` passes normal validation.
BOT_USER = "envision-github@setu.example"
LEGACY_BOT_USER = "envision-github@bot.invalid"
# Set while a GitHub change is being saved, so the Task hooks do not send the
# same change straight back to GitHub.
INBOUND_FLAG = "in_github_sync"


def _assert_bot_user(user_name: str) -> None:
	"""Verify an existing User is Envision's disabled, role-less GitHub sync bot."""
	info = frappe.db.get_value("User", user_name, ("enabled", "user_type"), as_dict=True)
	has_roles = bool(frappe.db.exists("Has Role", {"parent": user_name, "parenttype": "User"}))
	if not info or info.enabled or info.user_type != "Website User" or has_roles:
		frappe.throw(
			_(
				"Existing User {0} is not Envision's disabled, role-less GitHub sync bot. "
				"Resolve the account collision before continuing."
			).format(frappe.bold(user_name)),
			frappe.ValidationError,
		)


def ensure_bot_user() -> None:
	"""after_install and after_migrate: create the user once, never alter it."""
	if frappe.db.exists("User", BOT_USER):
		_assert_bot_user(BOT_USER)
		return
	user = frappe.get_doc(
		{
			"doctype": "User",
			"email": BOT_USER,
			"first_name": "GitHub",
			"enabled": 0,
			"send_welcome_email": 0,
			"user_type": "Website User",
		}
	)
	user.flags.no_welcome_mail = True
	user.insert(ignore_permissions=True)


def inbound() -> bool:
	return bool(frappe.flags.get(INBOUND_FLAG))


@contextmanager
def syncing() -> Iterator[None]:
	"""Apply a change from GitHub: the Task hooks do not send it straight back. The
	flag is put back afterwards, also on failure."""
	previous_flag = frappe.flags.get(INBOUND_FLAG)
	frappe.flags[INBOUND_FLAG] = True
	try:
		yield
	finally:
		frappe.flags[INBOUND_FLAG] = previous_flag


@contextmanager
def as_bot() -> Iterator[None]:
	"""Run Task saves as the integration user, then restore the session."""
	previous_user = frappe.session.user
	previous_flag = frappe.flags.get(INBOUND_FLAG)
	ensure_bot_user()
	# Fixed attribution identity, never supplied by a request; callers gate the routed Task.
	# No roles or login are granted here. See docs/github-transaction-boundaries.md.
	frappe.set_user(BOT_USER)  # nosemgrep: frappe-setuser
	frappe.flags[INBOUND_FLAG] = True
	try:
		yield
	finally:
		frappe.flags[INBOUND_FLAG] = previous_flag
		# Always restore the caller's identity, including when validation or GitHub sync fails.
		frappe.set_user(previous_user)  # nosemgrep: frappe-setuser
