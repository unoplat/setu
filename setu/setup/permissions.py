"""Envision roles' own Project and Task permissions (Layer 2).

``Envision User`` and ``Envision Administrator`` carry the Project and Task
role permissions themselves, so one Envision role is enough to work in
Envision. The rows are Custom DocPerms on ERPNext's DocTypes, never changes to
ERPNext's JSON. They reach Envision projects only: the permission hooks in
``setu.project_access`` deny these roles everything else.

The first Custom DocPerm on a DocType makes Frappe ignore its standard rows,
so ERPNext's rows are copied first (``setup_custom_perms``). Rows already on
the site are never changed, and with ``respect_removed`` a rule the site
deleted on purpose (a "Removed" Permission Log entry, as in ERPNext's
``mirror_select_perms_to_custom_docperm`` patch) is not added again.
"""

import json

import frappe
from frappe.permissions import setup_custom_perms
from frappe.utils import cint

from setu.access import ENVISION_ADMIN, ENVISION_USER

# Members get no share (a share could open a project to a non-member) and no
# delete (only admins delete Envision projects and tasks). Export stays off:
# Envision's data leaves through its own screens.
ENVISION_DOCPERMS: dict[str, dict[str, tuple[str, ...]]] = {
	"Project": {
		ENVISION_USER: ("read", "write", "report", "print", "email"),
		ENVISION_ADMIN: ("read", "write", "create", "delete", "report", "print", "email"),
	},
	"Task": {
		ENVISION_USER: ("read", "write", "create", "report", "print", "email"),
		ENVISION_ADMIN: ("read", "write", "create", "delete", "report", "print", "email"),
	},
}

# Custom DocPerm defaults read and export to 1, so every right is set explicitly.
PTYPES = (
	"select",
	"read",
	"write",
	"create",
	"delete",
	"submit",
	"cancel",
	"amend",
	"report",
	"export",
	"import",
	"share",
	"print",
	"email",
)


def removed_roles(doctype: str) -> set[str]:
	"""Roles whose permlevel 0 rule on ``doctype`` this site deleted."""
	roles = set()
	for changes in frappe.get_all(
		"Permission Log",
		filters={
			"for_doctype": "DocType",
			"for_document": doctype,
			"reference_type": "Custom DocPerm",
			"status": "Removed",
		},
		pluck="changes",
	):
		try:
			before = (json.loads(changes) or {}).get("from") or {}
		except (TypeError, ValueError):
			continue
		if not cint(before.get("permlevel")) and before.get("role"):
			roles.add(before["role"])
	return roles


def grant_envision_docperms(respect_removed: bool) -> list[str]:
	"""Add the Envision roles' Project and Task rules where missing (idempotent).

	Returns ``"<DocType> / <role>"`` for each rule added.
	"""
	added: list[str] = []
	can_check_removed = respect_removed and frappe.db.exists("DocType", "Permission Log")
	for doctype, roles in ENVISION_DOCPERMS.items():
		if not frappe.db.exists("DocType", doctype):
			continue
		removed = removed_roles(doctype) if can_check_removed else set()
		changed = bool(setup_custom_perms(doctype))
		for role, ptypes in roles.items():
			if not frappe.db.exists("Role", role):
				continue
			if frappe.db.exists("Custom DocPerm", {"parent": doctype, "role": role, "permlevel": 0}):
				continue
			if role in removed:
				print(f"Envision permissions: {doctype} / {role} skipped, this site removed the rule.")
				continue
			row = frappe.new_doc("Custom DocPerm")
			row.update(
				{
					"parent": doctype,
					"parenttype": "DocType",
					"parentfield": "permissions",
					"role": role,
					"permlevel": 0,
					"if_owner": 0,
				}
			)
			for ptype in PTYPES:
				row.set(ptype, 1 if ptype in ptypes else 0)
			row.insert(ignore_permissions=True)
			added.append(f"{doctype} / {role}")
			changed = True
		if changed:
			frappe.clear_cache(doctype=doctype)
	if added:
		print(f"Envision permissions: added {', '.join(added)}")
	return added


def grant_envision_docperms_on_install() -> None:
	grant_envision_docperms(respect_removed=False)


def grant_envision_docperms_on_migrate() -> None:
	grant_envision_docperms(respect_removed=True)


def remove_envision_docperms() -> None:
	"""Uninstall: drop the Envision roles' rules on Project and Task. The
	ERPNext rows copied beside them stay, so the site keeps whatever it set."""
	for doctype in ENVISION_DOCPERMS:
		names = frappe.get_all(
			"Custom DocPerm",
			filters={"parent": doctype, "role": ["in", list(ENVISION_DOCPERMS[doctype])]},
			pluck="name",
		)
		for name in names:
			frappe.delete_doc("Custom DocPerm", name, ignore_permissions=True, force=True)
		if names:
			frappe.clear_cache(doctype=doctype)
