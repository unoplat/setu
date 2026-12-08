"""Layer 2 per-project access: give the Envision roles their own Project and
Task permissions, and remove the shares that would bypass membership.

Frappe grants a shared document even when a permission hook denies it, so a
DocShare on an Envision project or a record in it would keep it open to a
non-member. Shares held by Envision Administrators stay (they open every
project anyway). No memberships are created: projects start with none.
"""

import frappe

from setu.access import is_envision_admin
from setu.project_access import delete_shares, project_shares
from setu.setup.permissions import grant_envision_docperms


def execute() -> None:
	grant_envision_docperms(respect_removed=True)

	if not frappe.db.has_column("Project", "envision_enabled"):
		return
	Project = frappe.qb.DocType("Project")
	envision_projects = frappe.qb.from_(Project).select(Project.name).where(Project.envision_enabled == 1)
	stale = [
		row.name
		for row in project_shares(envision_projects)
		if row.everyone or not (row.user == "Administrator" or is_envision_admin(row.user))
	]
	delete_shares(stale)
	print(f"Envision Layer 2: removed {len(stale)} share(s) on Envision projects and their records.")
