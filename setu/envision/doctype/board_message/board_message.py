from html import unescape

import frappe
from bs4 import BeautifulSoup
from frappe import _
from frappe.model.db_query import DatabaseQuery
from frappe.model.document import Document
from frappe.utils import cint, now_datetime, sanitize_html

from setu.access import can_access_project, has_envision_access, is_envision_admin, is_envision_enabled

PIN_LIMIT = 5


class PinLimitError(frappe.ValidationError):
	"""The caller can retry with a pin to replace."""


class BoardMessage(Document):
	"""A durable project message. Tags, replies, files and follows are native
	Frappe records, not duplicated in custom fields (ADR 0003)."""

	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		archived_at: DF.Datetime | None
		category: DF.Literal["", "Announcement", "Update", "Decision", "Question"]
		comment_count: DF.Int
		content: DF.TextEditor
		edited_at: DF.Datetime | None
		is_archived: DF.Check
		is_pinned: DF.Check
		last_activity_at: DF.Datetime | None
		project: DF.Link
		title: DF.Data
	# end: auto-generated types

	def validate(self):
		before = self.get_doc_before_save()
		if not self.project:
			frappe.throw(_("A board message belongs to a project"), frappe.MandatoryError)
		if before and self.project != before.project:
			frappe.throw(_("A message cannot move to another project."), frappe.PermissionError)
		check_board_access(self.project)
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("Message title is required"), frappe.MandatoryError)
		self.category = self.category or ""
		if not before or self.has_value_changed("content"):
			self.validate_body()

		# Only the comment hooks change these. In particular a stale Desk form
		# must not put them back to what they were when it opened.
		self.comment_count = before.comment_count if before else 0
		self.last_activity_at = before.last_activity_at if before else self.creation
		self.edited_at = before.edited_at if before else None
		if before:
			if self.owner != before.owner:
				frappe.throw(_("The author of a message cannot change."), frappe.PermissionError)
			edited = any(
				(self.get(key) or "") != (before.get(key) or "") for key in ("title", "content", "category")
			)
			if edited or self.has_value_changed("_user_tags"):
				require_editor(before)
			if edited:
				self.edited_at = now_datetime()

		self.is_archived = int(bool(cint(self.is_archived)))
		self.is_pinned = int(bool(cint(self.is_pinned)))
		if self.is_archived:
			if self.is_pinned and not (before and before.is_pinned):
				frappe.throw(_("Restore this message before pinning it."))
			self.is_pinned = 0
			self.archived_at = before.archived_at if before and before.is_archived else now_datetime()
		else:
			self.archived_at = None
			if self.is_pinned and not (before and before.is_pinned) and not pin_available(self.project):
				frappe.throw(_("Unpin one of the five pinned messages first."), PinLimitError)

	def validate_body(self):
		# Force sanitization even for privileged writers and JSON-looking input.
		self.content = sanitize_html((self.content or "").strip(), always_sanitize=True)
		body = BeautifulSoup(self.content, "html.parser")
		has_text = bool(unescape(body.get_text()).strip())
		has_media = any(media.get("src") for media in body.select("img, video, audio, source"))
		if not has_text and not has_media:
			frappe.throw(_("Message content is required"), frappe.MandatoryError)

	def after_insert(self):
		# Desk posts, like API posts, are read and followed by their author.
		from setu.board_activity import subscribe
		from setu.envision.doctype.envision_board_read.envision_board_read import set_reads

		assert self.name
		subscribe(self.name, {frappe.session.user})
		set_reads([self.name])

	def on_trash(self):
		if not can_manage(self.owner):
			frappe.throw(
				_("Only the author or an Envision Administrator can delete this message."),
				frappe.PermissionError,
			)
		# Read rows are real Links. Remove the thread's dynamic links in the
		# same transaction too, rather than waiting for Frappe's cleanup job.
		frappe.db.delete("Envision Board Read", {"board_message": self.name})
		frappe.db.delete("Comment", {"reference_doctype": self.doctype, "reference_name": self.name})
		frappe.db.delete("Document Follow", {"ref_doctype": self.doctype, "ref_docname": self.name})
		frappe.db.delete("Notification Log", {"document_type": self.doctype, "document_name": self.name})


def on_doctype_update():
	frappe.db.add_index("Board Message", ["project", "is_archived", "is_pinned"])


def pin_available(project: str) -> bool:
	# Serialize even the first pin. Use a current (locking) read, not the
	# snapshot taken before another request committed the fifth pin.
	frappe.db.get_value("Project", project, for_update=True)
	pins = frappe.db.get_values(
		"Board Message",
		{"project": project, "is_archived": 0, "is_pinned": 1},
		for_update=True,
		limit=PIN_LIMIT,
		order_by="name asc",
	)
	return len(pins) < PIN_LIMIT


def check_board_access(project: str) -> None:
	if not can_access_project(project) or not is_envision_enabled(project):
		frappe.throw(_("You cannot open this message board."), frappe.PermissionError)
	frappe.get_doc("Project", project).check_permission("read")


def can_manage(owner: str, user: str | None = None) -> bool:
	return owner == (user or frappe.session.user) or is_envision_admin(user)


def require_active(doc) -> None:
	if doc.is_archived:
		frappe.throw(_("Restore this message before changing it."))


def require_editor(doc) -> None:
	require_active(doc)
	if not can_manage(doc.owner):
		frappe.throw(
			_("Only the author or an Envision Administrator can edit this message."), frappe.PermissionError
		)


def has_permission(doc, ptype="read", user=None) -> bool:
	user = user or frappe.session.user
	if not doc.project:
		return ptype == "create" and has_envision_access(user)
	if ptype == "delete" and not can_manage(doc.owner, user):
		return False
	return bool(
		can_access_project(doc.project, user)
		and is_envision_enabled(doc.project)
		and frappe.has_permission("Project", "read", doc=doc.project, user=user)
	)


def get_permission_query_conditions(user=None, doctype=None) -> str:
	"""Keep ERPNext's Project rules as well as Layer 2, even in Desk and REST."""
	user = user or frappe.session.user
	if not has_envision_access(user) or not frappe.has_permission("Project", "read", user=user):
		return "1=0"
	query = DatabaseQuery("Project", user=user).execute(
		fields=["name"],
		user=user,
		filters={"envision_enabled": 1},
		order_by="",
		limit_page_length=0,
		run=False,
	)
	return f"`tabBoard Message`.`project` in ({query})"
