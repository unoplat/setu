"""Session access payload for the Envision SPA."""

import frappe

from setu.access import (
	envision_endpoint,
	envision_role_label,
	has_envision_access,
	is_envision_admin,
)


@frappe.whitelist()
@envision_endpoint("authenticated")
def get_access() -> dict:
	"""Return the signed-in user's Envision access state and basic profile.

	Intentionally does not enforce ``has_envision_access`` so an already-open SPA
	can detect mid-session revocation and route to ``/no-access``. Also supplies
	``full_name`` and ``user_image`` so the SPA does not need User DocType read
	permission to render the user menu.
	"""
	user = frappe.session.user
	info = frappe.get_cached_value("User", user, ("full_name", "user_image", "user_type")) or (
		user,
		None,
		None,
	)
	full_name, user_image, user_type = info
	has_access = has_envision_access(user)
	is_admin = is_envision_admin(user) if has_access else False
	return {
		"version": 1,
		"user": user,
		"full_name": full_name or user,
		"user_image": user_image,
		"has_access": has_access,
		"is_admin": is_admin,
		"role_label": envision_role_label(user),
		"can_read_projects": bool(has_access and frappe.has_permission("Project", "read", user=user)),
		# Only Envision Administrators create Envision projects (Layer 2).
		"can_create_projects": bool(is_admin and frappe.has_permission("Project", "create", user=user)),
		"can_open_desk": bool(user == "Administrator" or user_type != "Website User"),
	}
