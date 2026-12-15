"""Board reply hooks and subscriptions. Desk and Envision share the same thread."""

import re
from html import escape, unescape

import frappe
from frappe import _
from frappe.desk.notifications import extract_mentions
from frappe.utils import get_datetime, now_datetime, strip_html

from setu import search_maintenance
from setu.access import project_users
from setu.envision.doctype.board_message.board_message import require_active
from setu.envision.doctype.envision_board_read.envision_board_read import set_reads


def plain_text(content: str | None) -> str:
	# Preserve word boundaries between paragraphs without splitting inline text.
	text = re.sub(r"<(?:br\b|/(?:p|li|div|h[1-6]|tr)\b)[^>]*>", " ", content or "", flags=re.I)
	return " ".join(unescape(strip_html(text)).split())


def summary(text: str) -> str:
	return text if len(text) <= 160 else text[:157].rstrip() + "…"


def followers(name: str, *, for_update: bool = False) -> set[str]:
	return set(
		frappe.db.get_values(
			"Document Follow",
			{"ref_doctype": "Board Message", "ref_docname": name},
			"user",
			pluck=True,
			for_update=for_update,
		)
	)


def subscribe(name: str, users: set[str]) -> set[str]:
	"""Subscribe eligible readers while the message is locked. Unlike Desk's
	_follow_document, Inbox subscriptions don't require email digests enabled.
	Return the existing followers so a reply can notify them without a reread.
	"""
	existing = followers(name, for_update=True)
	missing = users - existing
	if missing:
		now = now_datetime()
		frappe.db.bulk_insert(
			"Document Follow",
			fields=[
				"name",
				"ref_doctype",
				"ref_docname",
				"user",
				"owner",
				"creation",
				"modified_by",
				"modified",
			],
			values=(
				(
					frappe.generate_hash(length=10),
					"Board Message",
					name,
					user,
					user,
					now,
					frappe.session.user,
					now,
				)
				for user in missing
			),
		)
	return existing


def alert(doc, users: set[str], comment=None) -> None:
	"""The caller selects recipients from project_users, not client-supplied IDs.
	Keep native Notification Log hooks (including realtime after commit)."""
	if not users:
		return
	subject = _("New reply on {0}") if comment else _("New message: {0}")
	fields = {
		"type": "Alert",
		"document_type": "Board Message",
		"document_name": doc.name,
		"from_user": frappe.session.user,
		"subject": subject.format(escape(doc.title)),
		"email_content": escape(summary(plain_text(comment.content if comment else doc.content))),
	}
	if comment:
		fields.update(source_doctype="Comment", source_name=comment.name)
	for user in sorted(users - {frappe.session.user}):
		frappe.get_doc({"doctype": "Notification Log", "for_user": user, **fields}).insert(
			ignore_permissions=True
		)


def is_reply(doc) -> bool:
	return doc.reference_doctype == "Board Message" and doc.comment_type == "Comment"


def active_thread(doc):
	# Lock the parent before inserting the reply: an archive cannot slip in,
	# and the counters reflect the preceding writer even under repeatable read.
	message = frappe.get_doc("Board Message", doc.reference_name, for_update=True)
	message.check_permission("read")
	require_active(message)
	return message


def validate_reply(doc, method=None) -> None:
	before = doc.get_doc_before_save()
	if not is_reply(doc) and not (before and is_reply(before)):
		return
	if before and any(
		doc.has_value_changed(field)
		for field in ("reference_doctype", "reference_name", "comment_type", "owner")
	):
		frappe.throw(_("The author and thread of a reply cannot change."), frappe.PermissionError)
	if doc.owner != frappe.session.user:
		frappe.throw(_("You can only edit your own comments."), frappe.PermissionError)
	doc.flags.board_thread = active_thread(doc)


def on_reply_insert(doc, method=None) -> None:
	if not is_reply(doc):
		return
	message = doc.flags.board_thread
	created_at = get_datetime(doc.creation)
	assert created_at
	frappe.db.set_value(
		"Board Message",
		message.name,
		{
			"comment_count": message.comment_count + 1,
			"last_activity_at": max(message.last_activity_at or message.creation, created_at),
		},
		update_modified=False,
	)
	readers = set(project_users(message.project))
	# Comment.after_insert already dispatched Mention notifications. Normalize
	# IDs just as validate_member_users does, including group mentions.
	mentioned = {user.casefold() for user in extract_mentions(doc.content or "")}
	participants = {user for user in readers if user.casefold() in mentioned} | {frappe.session.user}
	existing = subscribe(message.name, participants)
	alert(message, (existing & readers) - participants, doc)
	set_reads([message.name])


def on_reply_trash(doc, method=None) -> None:
	if not is_reply(doc):
		return
	if doc.owner != frappe.session.user:
		frappe.throw(_("You can only delete your own comments."), frappe.PermissionError)
	message = active_thread(doc)
	# on_trash runs before the row goes away. A deleted latest reply moves
	# the thread back down, but deleting the last one retains the post time.
	latest = frappe.db.get_value(
		"Comment",
		{
			"reference_doctype": "Board Message",
			"reference_name": message.name,
			"comment_type": "Comment",
			"name": ("!=", doc.name),
		},
		"creation",
		order_by="creation desc",
		for_update=True,
	)
	frappe.db.set_value(
		"Board Message",
		message.name,
		{"comment_count": max(0, message.comment_count - 1), "last_activity_at": latest or message.creation},
		update_modified=False,
	)


def index_reply(doc, method=None) -> None:
	# on_update runs on both insert and edit; after_delete covers removal.
	if is_reply(doc):
		search_maintenance.queue("Board Message", doc.reference_name)
