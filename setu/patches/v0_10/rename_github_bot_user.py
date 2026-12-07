"""Rename the GitHub sync bot User from ``.invalid`` to ``.example``.

Frappe v16.63.0 rejects ``.invalid`` email domains on ``User`` insert/email
change. Rename any existing legacy bot account in place before ``after_migrate``
runs ``ensure_bot_user()``, and update plain-Data ``Comment.comment_email``
references that ``frappe.rename_doc`` does not rewrite.
"""

import frappe
from frappe import _
from frappe.model.rename_doc import rename_doc

from setu.github.bot import BOT_USER, LEGACY_BOT_USER, _assert_bot_user


def execute() -> None:
	legacy_exists = bool(frappe.db.exists("User", LEGACY_BOT_USER))
	new_exists = bool(frappe.db.exists("User", BOT_USER))

	if legacy_exists and new_exists:
		frappe.throw(
			_(
				"Both {0} and {1} exist. Resolve the duplicate GitHub bot user manually before migrating."
			).format(frappe.bold(LEGACY_BOT_USER), frappe.bold(BOT_USER)),
			frappe.ValidationError,
		)

	if legacy_exists:
		_assert_bot_user(LEGACY_BOT_USER)
		# frappe.rename_doc does not take ignore_permissions; the model function does.
		rename_doc(
			doctype="User",
			old=LEGACY_BOT_USER,
			new=BOT_USER,
			force=True,
			merge=False,
			ignore_permissions=True,
			show_alert=False,
		)

	# Comment.comment_email is a plain Data field, so rename_doc does not rewrite it.
	Comment = frappe.qb.DocType("Comment")
	(
		frappe.qb.update(Comment)
		.set(Comment.comment_email, BOT_USER)
		.where(Comment.comment_email == LEGACY_BOT_USER)
		.run()
	)
