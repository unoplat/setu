"""Convert existing Story tasks and saved view filters to Task, and remove the unused Story Task Type."""

import frappe

from setu.api.view import rename_filter_value
from setu.setup.task_types import create_envision_task_types

STORY_TYPE = "Story"
TASK_TYPE = "Task"


def execute() -> None:
	create_envision_task_types()

	if frappe.db.has_column("Project", "envision_enabled"):
		task = frappe.qb.DocType("Task")
		project = frappe.qb.DocType("Project")
		envision_projects = frappe.qb.from_(project).select(project.name).where(project.envision_enabled == 1)

		(
			frappe.qb.update(task)
			.set(task.type, TASK_TYPE)
			.where(task.project.isin(envision_projects))
			.where(task.type == STORY_TYPE)
		).run()
		frappe.clear_document_cache("Task")

	if frappe.db.table_exists("Envision View"):
		rename_filter_value("type", STORY_TYPE, TASK_TYPE)

	if frappe.db.exists("Task Type", STORY_TYPE) and not frappe.db.exists("Task", {"type": STORY_TYPE}):
		try:
			frappe.delete_doc("Task Type", STORY_TYPE, ignore_permissions=True)
		except frappe.LinkExistsError:
			# Keep Story if a non-Envision ERPNext record still links to it.
			frappe.clear_messages()
