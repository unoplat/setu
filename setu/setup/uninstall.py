"""Undo what Envision changed on standard ERPNext records (ADR 0001)."""

import frappe

from setu.setup.permissions import remove_envision_docperms


def before_uninstall() -> None:
	# Blocked is Envision's status; without Envision the Task's status options
	# no longer offer it, so those Tasks go back to Open.
	frappe.db.set_value("Task", {"status": "Blocked"}, "status", "Open", update_modified=False)
	# The Envision roles' own Project and Task rules go; the ERPNext rules
	# copied into Custom DocPerm beside them stay as the site has them.
	remove_envision_docperms()
