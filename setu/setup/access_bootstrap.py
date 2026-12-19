"""One-time access bootstrap for Layer 1 permissions (Decision D1).

On upgrade or fresh install, only enabled internal ``System User``s who hold
``System Manager`` are granted ``Envision Administrator``; everyone else must
be assigned ``Envision User`` or ``Envision Administrator`` in Frappe Desk.

Users whose roles are governed by a Role Profile are skipped because Frappe's
``User.validate()`` overwrites direct role edits to match the profile. Skips,
failed grants and other actionable warnings are printed and also saved as one
Error Log entry so admins on hosted benches see them.

Users without an Envision role whose ``default_app`` is Envision have it
cleared so sign-in does not keep sending them to Envision.
"""

import frappe

from setu.access import ENVISION_ADMIN, ENVISION_ROLES, member_users
from setu.github.bot import BOT_USER
from setu.setup.roles import setup_envision_roles

ENVISION_CONTENT_DOCTYPES = (
	"Board Message",
	"Envision Board Read",
	"Envision Module",
	"Envision Link",
	"Envision Link Type",
	"Envision View",
	"Envision Todo",
	"Envision Todo List",
)


def _user_role_profiles(user: str) -> list[str]:
	"""Return Role Profiles attached to ``user`` (supports v16 child table and legacy field)."""
	profiles: list[str] = []
	if frappe.db.table_exists("User Role Profile"):
		profiles.extend(
			frappe.get_all(
				"User Role Profile",
				filters={"parent": user, "parenttype": "User"},
				pluck="role_profile",
			)
		)
	if frappe.db.has_column("User", "role_profile_name"):
		legacy = frappe.db.get_value("User", user, "role_profile_name")
		if legacy and legacy not in profiles:
			profiles.append(legacy)
	return profiles


def _custom_docperm_notice() -> str | None:
	custom = frappe.get_all(
		"Custom DocPerm",
		filters={"parent": ["in", list(ENVISION_CONTENT_DOCTYPES)]},
		pluck="parent",
		distinct=True,
	)
	if not custom:
		return None
	return (
		"Custom DocPerm rows exist for "
		f"{', '.join(sorted(custom))}. Review them in Role Permissions Manager "
		"so non-Envision roles cannot access Envision DocTypes."
	)


def _clear_envision_default_app() -> tuple[list[str], str | None]:
	"""Stop sending users without an Envision role to Envision after sign-in.

	``frappe.apps.get_default_path()`` follows ``User.default_app`` without a
	permission check, so a non-member whose default app is Envision would land
	on it every time. Uses ``frappe.db.set_value`` so unrelated ``User.validate``
	failures on legacy users cannot block the migrate.
	"""
	cleared: list[str] = []
	if frappe.db.has_column("User", "default_app"):
		candidates = frappe.get_all(
			"User",
			filters={"default_app": "setu", "name": ["!=", "Administrator"]},
			pluck="name",
		)
		members = set(member_users(include_admin_account=False))
		for user_name in sorted(candidates):
			if user_name in members:
				continue
			frappe.db.set_value("User", user_name, "default_app", None, update_modified=False)
			cleared.append(user_name)

	site_notice = None
	if frappe.db.get_single_value("System Settings", "default_app") == "setu":
		site_notice = (
			"System Settings > Default App is Envision (setu). Users without an Envision "
			"role will land on Envision's No access page after sign-in; consider changing it."
		)
	return cleared, site_notice


def bootstrap_envision_access() -> list[str]:
	"""Grant ``Envision Administrator`` to enabled System Manager desk users (idempotent)."""
	setup_envision_roles()

	User = frappe.qb.DocType("User")
	HasRole = frappe.qb.DocType("Has Role")

	system_managers = (
		frappe.qb.from_(User)
		.inner_join(HasRole)
		.on((HasRole.parent == User.name) & (HasRole.parenttype == "User"))
		.select(User.name)
		.distinct()
		.where(
			(User.enabled == 1)
			& (User.user_type == "System User")
			& (User.name.notin(["Administrator", "Guest", BOT_USER]))
			& (HasRole.role == "System Manager")
		)
		.run(pluck=True)
	)

	granted: list[str] = []
	skipped_profiles: list[tuple[str, list[str]]] = []
	failed: list[tuple[str, str]] = []

	for idx, user_name in enumerate(sorted(system_managers)):
		existing_roles = set(
			frappe.get_all(
				"Has Role",
				filters={"parent": user_name, "parenttype": "User", "role": ["in", list(ENVISION_ROLES)]},
				pluck="role",
			)
		)
		if existing_roles:
			continue

		profiles = _user_role_profiles(user_name)
		if profiles:
			skipped_profiles.append((user_name, profiles))
			continue

		# One legacy User failing validation must not abort the migrate or
		# stop the remaining System Managers from being granted.
		savepoint = f"envision_bootstrap_{idx}"
		frappe.db.savepoint(savepoint)
		try:
			user_doc = frappe.get_doc("User", user_name)
			user_doc.append_roles(ENVISION_ADMIN)
			user_doc.flags.ignore_mandatory = True
			user_doc.save(ignore_permissions=True)
			user_doc.add_comment("Info", "Granted Envision Administrator during Layer 1 permissions setup.")
		except Exception as exc:
			frappe.db.rollback(save_point=savepoint)
			failed.append((user_name, str(exc)))
			continue
		granted.append(user_name)

	cleared_default_app, site_default_app_notice = _clear_envision_default_app()

	if granted:
		print(f"Envision Layer 1 bootstrap: granted {ENVISION_ADMIN} to {', '.join(granted)}")
	if cleared_default_app:
		print(
			"Envision Layer 1 bootstrap: cleared Default App (Envision) for users without an "
			f"Envision role: {', '.join(cleared_default_app)}"
		)

	warnings: list[str] = [
		f"Skipped {user_name} (roles managed by Role Profile: {', '.join(profiles)}). Add {ENVISION_ADMIN} to that profile in Desk."
		for user_name, profiles in skipped_profiles
	]
	warnings += [
		f"Could not grant {ENVISION_ADMIN} to {user_name}: {error}. Fix the user and assign the role in Desk."
		for user_name, error in failed
	]
	docperm_notice = _custom_docperm_notice()
	if docperm_notice:
		warnings.append(docperm_notice)
	if site_default_app_notice:
		warnings.append(site_default_app_notice)

	for warning in warnings:
		print(f"Envision Layer 1 bootstrap: {warning}")
	if warnings:
		# Console output is easy to miss on hosted benches; keep one summary
		# in Desk's Error Log as well.
		frappe.log_error(
			title="Envision Layer 1 Permissions Bootstrap",
			message="Envision Layer 1 permissions setup needs attention:\n\n"
			+ "\n".join(f"- {warning}" for warning in warnings),
		)
	return granted


def after_install() -> None:
	bootstrap_envision_access()
