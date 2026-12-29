"""Convert Envision's Story tasks and saved view filters to Task.

The Story Task Type itself stays: setup reused one the site already had, so
nothing tells Envision's from the site's own, and Envision no longer offers it.
"""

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
