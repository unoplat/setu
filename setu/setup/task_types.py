"""The Task Types Envision ships with: Story, Task and Bug.

Envision reuses ERPNext's own ``Task.type`` (Link → Task Type) rather than a
field of its own. Created on install and on every migrate when missing, so a
deleted one comes back. One that exists is left as it is.
"""

import frappe

# In the order the type picker lists them (setu.api.task.TASK_TYPES).
BUILT_IN_TASK_TYPES = ("Story", "Task", "Bug")


def create_envision_task_types() -> None:
	existing = {name.casefold() for name in frappe.get_all("Task Type", pluck="name")}
	for name in BUILT_IN_TASK_TYPES:
		if name.casefold() in existing:
			continue
		# Task Type is named by prompt, so the name given is kept.
		frappe.get_doc({"doctype": "Task Type", "name": name, "weight": 0}).insert(ignore_permissions=True)
