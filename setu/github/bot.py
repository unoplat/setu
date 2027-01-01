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


def _validate_bot_user(user_name: str, *, remove_default_wiki_role: bool = False) -> None:
	"""Require a disabled, role-less bot; only the legacy rename may clean up Wiki's role."""
	info = frappe.db.get_value("User", user_name, ("enabled", "user_type", "first_name"), as_dict=True)
	if info and not info.enabled and info.user_type == "Website User":
		filters = {"parent": user_name, "parenttype": "User"}
		roles = frappe.get_all("Has Role", filters=filters, fields=["role", "parentfield"])
		if not roles:
			return
		# Wiki's User.after_insert hook also runs for disabled Website Users.
		# Never remove any other role or edit an account that doesn't match the bot we create.
		if (
			remove_default_wiki_role
			and user_name == LEGACY_BOT_USER
			and info.first_name == "GitHub"
			and all(row.role == "Wiki User" and row.parentfield == "roles" for row in roles)
		):
			frappe.db.delete("Has Role", {**filters, "parentfield": "roles", "role": "Wiki User"})
			frappe.clear_document_cache("User", user_name)
			frappe.clear_cache(user=user_name)
			return

	frappe.throw(
		_(
			"Envision's GitHub sync bot {0} must be a disabled Website User with no roles. "
			"Check for an account collision or an app that assigns roles automatically."
		).format(frappe.bold(user_name)),
		frappe.ValidationError,
	)


def ensure_bot_user() -> None:
	"""Create the bot once. Validate existing accounts without modifying them."""
	if frappe.db.exists("User", BOT_USER):
		_validate_bot_user(BOT_USER)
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

	# Other apps can add roles or role profiles during insert, even through a
	# separate User document. Only undo those grants on the bot we just inserted.
	# Saving without roles lets Frappe recalculate Website User if a Desk role
	# made it a System User.
	user.reload()
	if (
		user.name == BOT_USER
		and not user.enabled
		and user.first_name == "GitHub"
		and user.user_type in ("Website User", "System User")
		and (user.roles or user.get("role_profile_name") or user.get("role_profiles"))
	):
		if user.meta.has_field("role_profile_name"):
			user.role_profile_name = None
		if user.meta.has_field("role_profiles"):
			user.set("role_profiles", [])
		user.set("roles", [])
		user.save(ignore_permissions=True)
	_validate_bot_user(BOT_USER)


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
