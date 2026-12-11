from setu.access import has_envision_access


def has_app_permission() -> bool:
	"""Show Envision only to signed-in internal users with an Envision role.

	Called by Frappe's ``/apps`` switcher and v16 Desktop App icons. Envision's
	``/envision`` entry page, ``setu.api.*`` endpoints and Envision DocTypes
	enforce the same gate server-side.
	"""
	return has_envision_access()
