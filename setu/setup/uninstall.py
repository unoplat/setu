"""Undo what Envision changed on standard ERPNext records (ADR 0001)."""

import frappe

from setu.setup.permissions import remove_envision_docperms


def before_uninstall() -> None:
	# Backlog and Blocked are Envision's statuses; without Envision the Task's
	# status options no longer offer them, so those Tasks go back to Open.
	frappe.db.set_value(
		"Task", {"status": ["in", ["Backlog", "Blocked"]]}, "status", "Open", update_modified=False
	)
	# The Envision roles' own Project and Task rules go; the ERPNext rules
	# copied into Custom DocPerm beside them stay as the site has them.
	remove_envision_docperms()
