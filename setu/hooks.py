app_name = "setu"
app_title = "Envision"
app_publisher = "Unoplat Technologies Private Limited"
app_description = "Project and Knowledge Management"
app_email = "jayghiya@unoplat.io"
app_license = "agpl-3.0"

# Apps
# ------------------

required_apps = ["erpnext"]

# Website
# ------------------

# Deep links into the Envision SPA all render www/envision.html.
website_route_rules = [
	{"from_route": "/envision/<path:app_path>", "to_route": "envision"},
]

# Register the standalone frontend and its permission callback.
# Frappe v16's Desktop tile is shipped in desktop_icon/envision.json.
add_to_apps_screen = [
	{
		"name": "setu",
		"logo": "/assets/setu/images/envision.svg",
		"title": "Envision",
		"route": "/envision",
		"has_permission": "setu.api.permission.has_app_permission",
	}
]

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/setu/css/setu.css"
# app_include_js = "/assets/setu/js/setu.js"

# include js, css files in header of web template
# web_include_css = "/assets/setu/css/setu.css"
# web_include_js = "/assets/setu/js/setu.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "setu/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Svg Icons
# ------------------
# include app icons in desk
# app_include_icons = "setu/public/icons.svg"

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# 	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# automatically load and sync documents of this doctype from downstream apps
# importable_doctypes = [doctype_1]

# Jinja
# ----------

# add methods and filters to jinja environment
# jinja = {
# 	"methods": "setu.utils.jinja_methods",
# 	"filters": "setu.utils.jinja_filters"
# }

# Installation
# ------------

# before_install = "setu.install.before_install"
# Custom Fields and Property Setters on ERPNext DocTypes, and the built-in
# Link Types (setu/setup/).
# The GitHub integration user that changes from GitHub are saved as
# (setu.github.bot); created once, disabled and without roles.
after_install = [
	"setu.setup.roles.setup_envision_roles",
	"setu.setup.custom_fields.create_envision_custom_fields",
	"setu.setup.property_setters.create_envision_property_setters",
	"setu.setup.link_types.create_envision_link_types",
	"setu.setup.task_types.create_envision_task_types",
	"setu.github.bot.ensure_bot_user",
	"setu.setup.access_bootstrap.after_install",
	"setu.setup.permissions.grant_envision_docperms_on_install",
	"setu.push.keys.ensure_keys",
]
after_migrate = [
	"setu.setup.roles.sync_envision_roles",
	"setu.setup.custom_fields.create_envision_custom_fields",
	"setu.setup.property_setters.create_envision_property_setters",
	"setu.setup.link_types.create_envision_link_types",
	"setu.setup.task_types.create_envision_task_types",
	"setu.github.bot.ensure_bot_user",
	"setu.setup.permissions.grant_envision_docperms_on_migrate",
	"setu.push.keys.ensure_keys",
]

# Uninstallation
# ------------

before_uninstall = "setu.setup.uninstall.before_uninstall"
# after_uninstall = "setu.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "setu.utils.before_app_install"
# after_app_install = "setu.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "setu.utils.before_app_uninstall"
# after_app_uninstall = "setu.utils.after_app_uninstall"

# Build
# ------------------
# To hook into the build process

# after_build = "setu.build.after_build"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "setu.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
# 	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
# 	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# Layer 2 (setu.project_access): Envision projects and their Tasks are open to
# Envision Administrators and the project's members; everything else keeps
# ERPNext's role rules. Frappe combines these with ERPNext's own hooks.
permission_query_conditions = {
	"Project": "setu.project_access.get_project_permission_query_conditions",
	"Task": "setu.project_access.get_task_permission_query_conditions",
	# Tags and attachments of records in projects the user cannot open.
	"Tag Link": [
		"setu.project_access.get_tag_link_permission_query_conditions",
		"setu.project_access.get_board_reference_conditions",
	],
	"File": [
		"setu.project_access.get_file_permission_query_conditions",
		"setu.project_access.get_board_reference_conditions",
	],
	"Comment": "setu.project_access.get_board_reference_conditions",
	"Notification Log": "setu.project_access.get_board_reference_conditions",
	"Document Follow": "setu.project_access.get_board_reference_conditions",
	"Envision Board Read": "setu.envision.doctype.envision_board_read.envision_board_read.get_permission_query_conditions",
	"Envision Project Member": "setu.envision.doctype.envision_project_member.envision_project_member.get_permission_query_conditions",
	"Board Message": "setu.envision.doctype.board_message.board_message.get_permission_query_conditions",
	"Envision Module": "setu.envision.doctype.envision_module.envision_module.get_permission_query_conditions",
	"Envision Link": "setu.envision.doctype.envision_link.envision_link.get_permission_query_conditions",
	"Envision Link Type": "setu.envision.doctype.envision_link_type.envision_link_type.get_permission_query_conditions",
	"Envision View": "setu.envision.doctype.envision_view.envision_view.get_permission_query_conditions",
	"Envision Todo": "setu.envision.doctype.envision_todo.envision_todo.get_permission_query_conditions",
	"Envision Todo List": "setu.envision.doctype.envision_todo_list.envision_todo_list.get_permission_query_conditions",
	"Envision GitHub Project Settings": "setu.envision.doctype.envision_github_project_settings.envision_github_project_settings.get_permission_query_conditions",
	"Envision GitHub Issue Sync": "setu.envision.doctype.envision_github_issue_sync.envision_github_issue_sync.get_permission_query_conditions",
}
has_permission = {
	"Project": "setu.project_access.has_project_permission",
	"Task": "setu.project_access.has_task_permission",
	"File": "setu.project_access.has_board_reference_permission",
	"Tag Link": "setu.project_access.has_board_reference_permission",
	"Notification Log": "setu.project_access.has_board_reference_permission",
	"Document Follow": "setu.project_access.has_board_reference_permission",
	"Envision Board Read": "setu.envision.doctype.envision_board_read.envision_board_read.has_permission",
	"Envision Project Member": "setu.envision.doctype.envision_project_member.envision_project_member.has_permission",
	"Board Message": "setu.envision.doctype.board_message.board_message.has_permission",
	"Envision Module": "setu.envision.doctype.envision_module.envision_module.has_permission",
	"Envision Link": "setu.envision.doctype.envision_link.envision_link.has_permission",
	"Envision Link Type": "setu.envision.doctype.envision_link_type.envision_link_type.has_permission",
	"Envision View": "setu.envision.doctype.envision_view.envision_view.has_permission",
	"Envision Todo": "setu.envision.doctype.envision_todo.envision_todo.has_permission",
	"Envision Todo List": "setu.envision.doctype.envision_todo_list.envision_todo_list.has_permission",
	"Envision GitHub Project Settings": "setu.envision.doctype.envision_github_project_settings.envision_github_project_settings.has_permission",
	"Envision GitHub Issue Sync": "setu.envision.doctype.envision_github_issue_sync.envision_github_issue_sync.has_permission",
}

# Signing out, from Desk too, ends push on that browser, which a cookie of its
# own names to the server.
on_logout = "setu.push.devices.on_logout"

# Document Events
# ---------------
# Hook on document methods and events

# doc_events = {
# 	"*": {
# 		"on_update": "method",
# 		"on_cancel": "method",
# 		"on_trash": "method"
# 	}
# }

# Envision's rules for deleting a Project live in on_trash so Desk and the
# REST API follow them too (setu.api.project.guard_project_delete).
# Frappe's rename updates Link fields but not the names saved inside a Custom
# View's JSON filters, so each rename carries them over (setu.api.view).
# The search_maintenance hooks keep the ⌘K index in step; see Search below.
# (A leading underscore keeps the shared events out of the app's hooks.)
_search_index_events = {
	"on_change": "setu.search_maintenance.on_change",
	"after_delete": "setu.search_maintenance.after_delete",
	"after_rename": "setu.search_maintenance.after_rename",
}
# Images added in the rich text editor travel in the text until it is saved;
# the save stores them as Files on the record and marks the ones its text no
# longer uses; an hourly sweep deletes those still unused after a grace
# period, so an undo and save can bring them back (setu.api.media).
_inline_image_events = {
	"before_validate": "setu.api.media.store_record_images",
	"on_update": "setu.api.media.prune_record_images",
}
doc_events = {
	"Project": {
		"before_rename": "setu.github.projects.guard_project_rename",
		"validate": [
			"setu.api.project.guard_envision_enabled_change",
			"setu.api.project.validate_project_lead",
		],
		"on_trash": "setu.api.project.guard_project_delete",
		"on_change": "setu.search_maintenance.on_project_change",
		**_inline_image_events,
		"after_rename": [
			"setu.api.view.rename_project_filters",
			"setu.search_maintenance.on_project_rename",
			"setu.api.member.clear_member_cache_on_rename",
		],
	},
	# GitHub Issue sync (setu.github.links, docs/adr/0008): Subtasks of
	# published Tasks publish, changes record their delta keys and push after
	# commit, and deleting a linked Task deletes its Issue too.
	# A linked Task can't be renamed: its name is the marker in its Issue's body.
	"Task": {
		"before_rename": "setu.github.links.guard_task_rename",
		"validate": [
			"setu.project_access.guard_project_move",
			"setu.project_access.guard_task_dependencies",
			"setu.api.task.validate_task_links",
		],
		"after_insert": "setu.github.links.on_task_insert",
		"before_validate": "setu.api.media.store_record_images",
		"on_update": [
			"setu.api.media.publish_images_on_task_move",
			"setu.github.links.on_task_update",
			"setu.api.media.prune_record_images",
		],
		"on_trash": "setu.github.links.on_task_trash",
		**_search_index_events,
	},
	# A record moves between projects only for someone who can open the one it
	# leaves (setu.project_access.guard_project_move).
	"Envision Module": {
		"validate": "setu.project_access.guard_project_move",
		**_search_index_events,
		**_inline_image_events,
	},
	"Envision Link": {
		"validate": "setu.project_access.guard_project_move",
		**_search_index_events,
		**_inline_image_events,
	},
	"Board Message": {
		"validate": "setu.project_access.guard_project_move",
		**_search_index_events,
		**_inline_image_events,
	},
	# Personal todos stay out of the ⌘K search index, but still store and
	# prune inline images added in the rich text description editor.
	"Envision Todo": {**_inline_image_events},
	# Frappe's rename leaves the old name in each document's _user_tags. The
	# GitHub sync labels are never renamed or deleted: that would link or unlink
	# every Task carrying them, with no Task hook (setu.github.links).
	"Tag": {
		"before_rename": "setu.api.task.guard_tag_rename",
		"after_rename": "setu.api.task.rename_tag",
		"on_trash": "setu.api.task.guard_tag_delete",
	},
	# Frappe's tag API (Envision, Desk and REST alike) inserts a Tag Link as a
	# tag is added, after the Task's own save: a sync label that can't link the
	# Task (it was unlinked for good) rolls the add back, then private images on
	# the Task tree become public, then the github tag publishes it.
	"Tag Link": {
		"validate": "setu.project_access.guard_board_tag",
		"on_trash": "setu.project_access.guard_board_tag",
		"after_insert": [
			"setu.github.links.guard_tag_link_insert",
			"setu.api.media.publish_images_on_github_tag",
			"setu.github.links.on_tag_link_insert",
		],
	},
	# A deleted user's memberships go with them, so they never block the delete;
	# a rename moves the Link fields, and the member cache is rebuilt.
	"User": {
		"on_trash": [
			"setu.api.member.delete_user_memberships",
			"setu.github.user_auth.on_user_trash",
			"setu.envision.doctype.envision_board_read.envision_board_read.delete_user_reads",
			"setu.envision.doctype.envision_inbox_snooze.envision_inbox_snooze.delete_user_snoozes",
			"setu.push.devices.delete_user_devices",
		],
		"after_rename": [
			"setu.api.view.rename_user_filters",
			"setu.api.member.clear_member_cache_on_rename",
		],
	},
	# Every notification Frappe writes is a push candidate; the Inbox's rules
	# decide in a job (setu.push.deliver).
	"Notification Log": {
		"after_insert": "setu.push.deliver.on_notification_insert",
		"on_trash": "setu.envision.doctype.envision_inbox_snooze.envision_inbox_snooze.delete_log_snoozes",
	},
	# A share would open an Envision project to someone who is not a member
	# (Frappe grants shared documents after a permission hook denies them).
	"DocShare": {
		"validate": "setu.project_access.validate_project_share",
	},
	# Frappe shows a linked record's title without a permission check, so a
	# ToDo or a Timesheet row may point only at what the user can open
	# (setu.project_access, "References from other records").
	"ToDo": {
		"validate": "setu.project_access.guard_todo_reference",
	},
	"Timesheet": {
		"validate": "setu.project_access.guard_timesheet_references",
	},
	# Frappe keeps a deleted File's blob while any File shares its content hash,
	# even across the public and private folders. An editor image made public for
	# GitHub has such a twin, so its blob is freed once no File uses its address
	# (setu.api.media).
	"File": {
		"validate": "setu.project_access.guard_board_file",
		"on_trash": ["setu.project_access.guard_board_file", "setu.api.media.release_inline_image_blob"],
	},
	# A reply's quote is copied from the original when it is posted and kept
	# when the original goes (setu.api.timeline). A comment on a published Task is
	# sent to its GitHub Issue (setu.github.comments).
	"Comment": {
		"before_validate": ["setu.board_activity.validate_reply", "setu.api.media.store_comment_images"],
		"validate": [
			"setu.github.comments.guard_github_comment_edit",
			"setu.api.timeline.validate_quote",
			"setu.api.timeline.validate_mentions",
		],
		"after_insert": ["setu.github.comments.on_comment_insert", "setu.board_activity.on_reply_insert"],
		"on_update": [
			"setu.github.comments.on_comment_update",
			"setu.board_activity.index_reply",
			"setu.api.media.prune_comment_images_on_update",
		],
		"on_trash": [
			"setu.github.comments.guard_github_comment_delete",
			"setu.board_activity.on_reply_trash",
			"setu.api.timeline.release_quotes",
			"setu.github.comments.on_comment_trash",
		],
		"after_delete": ["setu.api.media.prune_comment_images_on_delete", "setu.board_activity.index_reply"],
	},
}

# Search
# ------
# The ⌘K search index (setu/search.py). Registered so Frappe builds it after
# migrate when missing and resumes an unfinished build every three hours.
# Registering also enrols it in Frappe's own on_update/on_trash index hooks,
# but those stop at the first registered class that is disabled or has no
# index (ERPNext's ItemSearch is off by default) and write before the commit.
# So Envision does not rely on them: the doc_events above (setu.search_maintenance)
# reindex or remove each record after its transaction commits, whatever the
# class order. When Frappe's hooks do reach this class they write the same row
# again earlier; the after-commit write, or the re-sync after a rollback, wins.

sqlite_search = ["setu.search.EnvisionSearch"]

# Scheduled Tasks
# ---------------

# Webhook receipts whose job was lost, the retry cron (which only enqueues itself in the
# long queue: setu.retry_jobs), the scan for what no event brings back, and GitHub's
# failed deliveries. Also push the notifications whose snooze ended (setu.push.deliver).
# Hourly: delete editor images unused past their grace period (setu.api.media).
scheduler_events = {
	"hourly": [
		"setu.api.media.sweep_unused_images",
	],
	"daily": [
		"setu.envision.doctype.envision_inbox_snooze.envision_inbox_snooze.sweep_orphans",
	],
	"cron": {
		"*/5 * * * *": [
			"setu.github.events.retry_pending_deliveries",
			"setu.github.recovery.run_recovery",
			"setu.github.pulls.reconcile",
			"setu.retry_jobs.enqueue_cron",
			"setu.push.deliver.push_returned",
		],
		"*/15 * * * *": [
			"setu.github.redelivery.run_redelivery",
		],
	},
}

# Envision Retry Job (docs/adr/0008). A row's handler must be in this allowlist,
# because the retry cron calls it by name. By the row's integration: the gate says the
# row must wait, the lock hook takes what comes before the row's own lock, and the
# on-done hook runs when the cron empties the row's delta.
retry_job_handlers = [
	"setu.github.inbound.apply_issue_delta",
	"setu.github.outbound.push_task_delta",
]
retry_job_gate = {"GitHub": "setu.github.retry.job_gated"}
retry_job_lock = {"GitHub": "setu.github.links.lock_for_job"}
retry_job_on_done = {"GitHub": "setu.github.links.mark_synced"}

# scheduler_events = {
# 	"all": [
# 		"setu.tasks.all"
# 	],
# 	"daily": [
# 		"setu.tasks.daily"
# 	],
# 	"hourly": [
# 		"setu.tasks.hourly"
# 	],
# 	"weekly": [
# 		"setu.tasks.weekly"
# 	],
# 	"monthly": [
# 		"setu.tasks.monthly"
# 	],
# }

# Testing
# -------

# before_tests = "setu.install.before_tests"

# Extend DocType Class
# ------------------------------
#
# Specify custom mixins to extend the standard doctype controller.
extend_doctype_class = {
	"Task": "setu.api.task.EnvisionTask",
	"File": "setu.project_access.EnvisionFile",
}

# Overriding Methods
# ------------------------------
#
# Frappe's tag removal runs no document hook, so Desk's and REST's removal of a
# GitHub sync label unlinks the Task here (setu.api.task.remove_tag).
override_whitelisted_methods = {
	"frappe.desk.doctype.tag.tag.get_tagged_docs": "setu.api.task.get_tagged_docs",
	"frappe.desk.doctype.tag.tag.remove_tag": "setu.api.task.remove_tag",
}
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# 	"Task": "setu.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["setu.utils.before_request"]
# after_request = ["setu.utils.after_request"]

# Job Events
# ----------
# before_job = ["setu.utils.before_job"]
# after_job = ["setu.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# 	{
# 		"doctype": "{doctype_1}",
# 		"filter_by": "{filter_by}",
# 		"redact_fields": ["{field_1}", "{field_2}"],
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_2}",
# 		"filter_by": "{filter_by}",
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_3}",
# 		"strict": False,
# 	},
# 	{
# 		"doctype": "{doctype_4}"
# 	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# 	"setu.auth.validate"
# ]

# Automatically update python controller files with type annotations for this app.
export_python_type_annotations = True

# Webhook receipt metadata contains no Issue bodies or credentials.
default_log_clearing_doctypes = {"Envision GitHub Delivery": 30}

# Translation
# ------------
# List of apps whose translatable strings should be excluded from this app's translations.
# ignore_translatable_strings_from = []
