"""Bootstrap for Envision's app-level roles.

Never shipped as fixtures, so site admins' edits in Desk are respected. Both
roles are created with ``desk_access = 1`` because Layer 1 targets internal
ERPNext ``System User``s managed via Frappe Desk.

Split as in Gameplan's ``roles.py``:

- ``setup_envision_roles`` (install and the one-time Layer 1 bootstrap) creates
  missing roles and turns ``desk_access`` back on through ``Role.save`` so
  ``Role.on_update`` runs.
- ``sync_envision_roles`` (every ``after_migrate``) only creates missing roles
  and never changes an existing one, so an admin's edit survives migrations.
"""

import frappe

from setu.access import ENVISION_ROLES


def _create_role(role_name: str) -> None:
	frappe.get_doc(
		{
			"doctype": "Role",
			"role_name": role_name,
			"desk_access": 1,
			"is_custom": 0,
			"disabled": 0,
		}
	).insert(ignore_permissions=True)


def setup_envision_roles() -> None:
	"""Create ``Envision User`` and ``Envision Administrator`` and ensure desk access."""
	for role_name in ENVISION_ROLES:
		if not frappe.db.exists("Role", role_name):
			_create_role(role_name)
			continue
		role = frappe.get_doc("Role", role_name)
		if not role.desk_access:
			role.desk_access = 1
			role.save(ignore_permissions=True)


def sync_envision_roles() -> None:
	"""Create missing Envision roles; leave existing ones exactly as admins set them."""
	for role_name in ENVISION_ROLES:
		if not frappe.db.exists("Role", role_name):
			_create_role(role_name)
		elif not frappe.db.get_value("Role", role_name, "desk_access"):
			print(
				f"Envision roles notice: {role_name} has Desk Access turned off. "
				"Envision expects it on for internal users; left unchanged."
			)
