from urllib.parse import quote

import frappe

# Serves the Envision React app (built into setu/public/envision by the
# frontend build; the entry HTML is copied to www/envision.html).
# Deep links resolve here via `website_route_rules` in hooks.py.

no_cache = 1


def get_context(context):
	if frappe.session.user == "Guest":
		# Keep the query string (e.g. ?view=board) so the user lands on the
		# exact URL they were sent after signing in. Built by hand because
		# werkzeug's `full_path` appends a trailing "?" even when empty.
		target = frappe.request.path
		if frappe.request.query_string:
			target += "?" + frappe.request.query_string.decode()
		frappe.local.flags.redirect_location = "/login?redirect-to=" + quote(target, safe="")
		# 302, not Frappe's default 301: browsers cache a 301, and this
		# redirect depends on the session.
		raise frappe.Redirect(302)

	# Signed-in users without an Envision role still get the SPA shell, on
	# purpose. The shell is static HTML with no Envision data: every
	# ``setu.api.*`` endpoint and every Envision DocType enforce
	# ``has_envision_access()`` on the server. The SPA's first call,
	# ``setu.api.access.get_access`` (authenticated level), returns
	# ``has_access: false`` and ``_authenticated.tsx`` routes straight to
	# ``/no-access``, which offers "Go to apps" and "Sign out". Throwing a
	# PermissionError here instead would show Frappe's 403 page, whose only
	# button is Login -> /login?redirect-to=/envision -> the same 403: a dead
	# end for users whose ``default_app`` points at Envision.

	# The SPA sends this back as X-Frappe-CSRF-Token on writes.
	csrf_token = frappe.sessions.get_csrf_token()
	# Persist a newly generated token on this GET through Frappe's normal
	# request transaction handling instead of committing mid-request.
	frappe.local.flags.commit = True
	context.csrf_token = csrf_token
	# Frappe v16 realtime connections use the site name as their namespace.
	context.frappe_site_name = frappe.local.site
	return context
