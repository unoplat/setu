"""Reset ``Comment.modified`` to ``creation`` on existing GitHub-imported comments.

Before comment editing shipped, ``setu.github.comments.insert_local`` backdated
``Comment.creation`` to GitHub's ``created_at`` while leaving ``Comment.modified``
at the later import timestamp. With edited-state detection comparing
``modified > creation``, those untouched imports falsely show as edited.
"""

import frappe

from setu.github import store


def execute() -> None:
	if not frappe.db.table_exists(store.COMMENT_SYNC, cached=False) or not frappe.db.table_exists(
		"Comment", cached=False
	):
		return
	if not frappe.db.exists(store.COMMENT_SYNC, {"origin": "GitHub"}):
		return

	Comment = frappe.qb.DocType("Comment")
	CommentSync = frappe.qb.DocType(store.COMMENT_SYNC)
	github_comments = (
		frappe.qb.from_(CommentSync).select(CommentSync.comment).where(CommentSync.origin == "GitHub")
	)

	(
		frappe.qb.update(Comment)
		.set(Comment.modified, Comment.creation)
		.where(Comment.name.isin(github_comments))
		.where(Comment.creation.isnotnull())
		.where(Comment.modified > Comment.creation)
	).run()
	frappe.clear_document_cache("Comment")
