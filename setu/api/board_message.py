"""Project message board. All writes, including pin swaps, use the request transaction."""

from datetime import date, timedelta
from typing import Literal

import frappe
from frappe import _
from frappe.query_builder import DocType
from frappe.query_builder.functions import Count
from frappe.utils import cint, get_datetime, sbool

from setu.access import envision_endpoint, is_envision_admin, project_users
from setu.api.inbox import mark_record_read
from setu.api.media import INLINE_IMAGE_MARK
from setu.api.task import clean_tags
from setu.api.timeline import (
	comment_on,
	delete_comment,
	document_activity,
	edit_comment,
	people_details,
	timestamp,
)
from setu.board_activity import alert, followers, plain_text, subscribe, summary
from setu.envision.doctype.board_message.board_message import (
	can_manage,
	check_board_access,
	pin_available,
	require_active,
	require_editor,
)
from setu.envision.doctype.envision_board_read.envision_board_read import READ, set_reads

MESSAGE_FIELDS = [
	"name",
	"title",
	"project",
	"category",
	"is_pinned",
	"content",
	"owner",
	"creation",
	"modified",
	"_user_tags",
	"is_archived",
	"archived_at",
	"edited_at",
	"comment_count",
	"last_activity_at",
]


@frappe.whitelist()
@envision_endpoint("user")
def list_messages(
	project: str,
	category: str | None = None,
	tag: str | None = None,
	author: str | None = None,
	query: str | None = None,
	from_date: str | None = None,
	to_date: str | None = None,
	include_archived: int = 0,
	sort: Literal["activity", "newest"] = "activity",
) -> list[dict]:
	"""One board, pins first. A date range applies to the post, not its replies."""
	check_board_access(project)
	filters = [["project", "=", project]]
	if not cint(include_archived):
		filters.append(["is_archived", "=", 0])
	if category:
		filters.append(["category", "=", category])
	if author:
		filters.append(["owner", "=", author])
	try:
		if from_date:
			filters.append(["creation", ">=", date.fromisoformat(from_date)])
		if to_date:
			filters.append(["creation", "<", date.fromisoformat(to_date) + timedelta(days=1)])
	except ValueError, OverflowError:
		frappe.throw(_("Enter the post date as YYYY-MM-DD."))
	rows = frappe.get_list(
		"Board Message",
		filters=filters,
		fields=MESSAGE_FIELDS,
		order_by="creation desc, name desc"
		if sort == "newest"
		else "last_activity_at desc, creation desc, name desc",
		limit_page_length=0,
	)
	if tag:
		rows = [
			row for row in rows if tag.casefold() in {t.casefold() for t in tags_from_value(row._user_tags)}
		]
	needle = " ".join((query or "").split()).casefold()
	excerpts = matching_replies([row.name for row in rows], needle) if needle else {}
	if needle:
		rows = [
			row
			for row in rows
			if row.name in excerpts
			or needle in row.title.casefold()
			or needle in plain_text(row.content).casefold()
		]

	states = read_states([row.name for row in rows])
	people = people_details({row.owner for row in rows})
	admin = is_envision_admin()
	messages = [message_summary(row, states, people, admin, excerpts.get(row.name)) for row in rows]
	# Pin order is independent of the activity/newest switch.
	pinned = sorted(
		(row for row in messages if row["is_pinned"]), key=lambda row: row["creation"], reverse=True
	)
	return pinned + [row for row in messages if not row["is_pinned"]]


def matching_replies(names: list[str], needle: str) -> dict[str, str]:
	"""Search visible text, not HTML attributes; keep the match in the snippet."""
	if not names:
		return {}
	excerpts = {}
	for row in frappe.get_all(
		"Comment",
		filters={
			"reference_doctype": "Board Message",
			"reference_name": ("in", names),
			"comment_type": "Comment",
		},
		fields=["reference_name", "content"],
		order_by="creation desc",
	):
		if row.reference_name in excerpts:
			continue
		text = plain_text(row.content)
		index = text.casefold().find(needle)
		if index >= 0:
			start = max(0, index - 50)
			excerpts[row.reference_name] = summary(("…" if start else "") + text[start:])
	return excerpts


@frappe.whitelist()
@envision_endpoint("user")
def get_message(name: str) -> dict:
	"""Read without moving the divider. The page then POSTs mark_message_read."""
	return message_detail(message_doc(name))


@frappe.whitelist()
@envision_endpoint("user")
def list_notifiable_users(project: str, query: str | None = None) -> dict:
	"""The unfiltered count drives the Announcement default even while searching."""
	check_board_access(project)
	eligible = set(project_users(project)) - {frappe.session.user}
	people = people_details(eligible)
	needle = (query or "").strip().casefold()
	users = [
		person
		for name, person in people.items()
		if needle in (person["full_name"] or "").casefold() or needle in name.casefold()
	]
	users.sort(key=lambda person: (person["full_name"] or person["name"]).casefold())
	return {"users": users, "total_count": len(people)}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def create_message(
	project: str,
	title: str,
	content: str,
	category: str = "",
	is_pinned: int = 0,
	tags: list[str] | str | None = None,
	notify_mode: Literal["none", "selected", "all"] = "none",
	notify_users: list[str] | str | None = None,
) -> dict:
	"""Post sanitized Tiptap HTML. Broadcast recipients don't subscribe implicitly."""
	check_board_access(project)
	recipients = set()
	if notify_mode != "none":
		eligible = set(project_users(project)) - {frappe.session.user}
		if notify_mode == "all":
			recipients = eligible
		else:
			selected = frappe.parse_json(notify_users) if isinstance(notify_users, str) else notify_users
			if (
				not isinstance(selected, list)
				or not selected
				or not all(isinstance(user, str) and user in eligible for user in selected)
			):
				frappe.throw(_("Choose people who can open this project."))
			else:
				recipients = set(selected)
	doc = frappe.new_doc("Board Message")
	doc.update(
		{"project": project, "title": title, "content": content, "category": category, "is_pinned": is_pinned}
	)
	doc.insert()
	replace_tags(doc, clean_tags(tags))
	if notify_mode == "selected":
		assert doc.name
		subscribe(doc.name, recipients)
	alert(doc, recipients)
	return {**message_detail(doc), "notified_count": len(recipients)}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_message(
	name: str,
	title: str | None = None,
	content: str | None = None,
	category: str | None = None,
	is_pinned: int | None = None,
	tags: list[str] | str | None = None,
) -> dict:
	"""Omitted fields stay unchanged; [] clears tags and an empty category clears it."""
	doc = lock_board_message(name) if is_pinned is not None else message_doc(name, "write", lock=True)
	require_active(doc)
	if any(value is not None for value in (title, content, category, tags)):
		require_editor(doc)
	changes = {"title": title, "content": content, "category": category, "is_pinned": is_pinned}
	if any(value is not None for value in changes.values()):
		doc.update({field: value for field, value in changes.items() if value is not None})
		doc.save()
	if tags is not None:
		replace_tags(doc, clean_tags(tags))
	return message_detail(doc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def pin_message(name: str, is_pinned: int = 1, replace: str | None = None) -> dict:
	"""Swap pins within one project and one transaction, including both Versions."""
	doc = lock_board_message(name)
	require_active(doc)
	if replace:
		if not cint(is_pinned) or doc.is_pinned or name == replace:
			frappe.throw(_("Choose a different message to unpin."))
		old = message_doc(replace, "write", lock=True)
		if old.project != doc.project or not old.is_pinned or old.is_archived:
			frappe.throw(_("Choose a pinned message on this board."))
		old.is_pinned = 0
		old.save()
	doc.is_pinned = int(bool(cint(is_pinned)))
	doc.save()
	return message_detail(doc)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def set_archived(name: str, is_archived: int, restore_pin: int = 0) -> dict:
	doc = lock_board_message(name)
	was_pinned = bool(doc.is_pinned)
	archive = bool(cint(is_archived))
	if archive != bool(doc.is_archived):
		doc.is_archived = int(archive)
		if not archive and cint(restore_pin):
			doc.is_pinned = int(pin_available(doc.project))
		doc.save()
	return {**message_detail(doc), "was_pinned": was_pinned}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_message(name: str) -> dict:
	doc = message_doc(name, "delete")
	frappe.delete_doc("Board Message", doc.name, delete_permanently=True)
	return {"name": doc.name}


@frappe.whitelist()
@envision_endpoint("user")
def get_message_activity(name: str) -> dict:
	return document_activity(message_doc(name))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def add_message_comment(name: str, content: str, reply_to: str | None = None) -> dict:
	doc = message_doc(name, lock=True)
	require_active(doc)
	return comment_on(doc, content, reply_to)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def update_message_comment(name: str, comment: str, content: str) -> dict:
	doc = message_doc(name, lock=True)
	require_active(doc)
	return edit_comment(doc, comment, content)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def delete_message_comment(name: str, comment: str) -> dict:
	doc = message_doc(name, lock=True)
	require_active(doc)
	return delete_comment(doc, comment)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def set_following(name: str, following: bool | str) -> dict:
	doc = message_doc(name, lock=True)
	follow = bool(sbool(following))
	if follow:
		subscribe(doc.name, {frappe.session.user})
	else:
		frappe.db.delete(
			"Document Follow",
			{"ref_doctype": doc.doctype, "ref_docname": doc.name, "user": frappe.session.user},
		)
	return {"is_following": follow}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def mark_message_read(name: str) -> dict:
	doc = message_doc(name, lock=True)
	set_reads([doc.name])
	mark_record_read("Board Message", doc.name)
	return {"name": doc.name, "is_unread": False}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def mark_message_unread(name: str) -> dict:
	doc = message_doc(name, lock=True)
	# A whole millisecond: the browser compares times no finer than that when it
	# places the "New" divider.
	set_reads([doc.name], (doc.last_activity_at or doc.creation) - timedelta(milliseconds=1))
	return {"name": doc.name, "is_unread": True}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def mark_all_messages_read(project: str) -> dict:
	"""Active messages only. The Inbox has its own independent Mark all read."""
	check_board_access(project)
	names = frappe.qb.get_query(
		"Board Message",
		fields=["name"],
		filters={"project": project, "is_archived": 0},
		ignore_permissions=False,
		for_update=True,
		order_by="name asc",
	).run(pluck=True)
	set_reads(names)
	return {"project": project, "count": len(names)}


@frappe.whitelist()
@envision_endpoint("user")
def get_unread_board_counts() -> dict[str, int]:
	"""A single sidebar request, counting active messages, not individual replies."""
	projects = frappe.get_list("Project", filters={"envision_enabled": 1}, pluck="name", limit_page_length=0)
	if not projects:
		return {}
	Message = DocType("Board Message")
	Read = DocType(READ)
	rows = (
		frappe.qb.from_(Message)
		.left_join(Read)
		.on((Read.board_message == Message.name) & (Read.user == frappe.session.user))
		.select(Message.project, Count(Message.name))
		.where(Message.project.isin(projects) & (Message.is_archived == 0))
		.where(Read.name.isnull() | (Message.last_activity_at > Read.last_read_at))
		.groupby(Message.project)
		.run()
	)
	return {**dict.fromkeys(projects, 0), **dict(rows)}


def read_states(names: list[str]) -> dict[str, dict]:
	"""One grouped query for the session user's markers and replies by others."""
	if not names:
		return {}
	Message = DocType("Board Message")
	Read = DocType(READ)
	Comment = DocType("Comment")
	user = frappe.session.user
	rows = (
		frappe.qb.from_(Message)
		.left_join(Read)
		.on((Read.board_message == Message.name) & (Read.user == user))
		.left_join(Comment)
		.on(
			(Comment.reference_doctype == "Board Message")
			& (Comment.reference_name == Message.name)
			& (Comment.comment_type == "Comment")
			& (Comment.owner != user)
			& (Read.last_read_at.isnull() | (Comment.creation > Read.last_read_at))
		)
		.select(Message.name, Read.last_read_at, Count(Comment.name).as_("unread_comment_count"))
		.where(Message.name.isin(names))
		.groupby(Message.name, Read.last_read_at)
		.run(as_dict=True)
	)
	return {row.name: row for row in rows}


def message_doc(name: str, ptype: str = "read", *, lock: bool = False):
	doc = frappe.get_doc("Board Message", name, for_update=lock)
	doc.check_permission(ptype)
	check_board_access(doc.get("project"))
	return doc


def lock_board_message(name: str):
	# Always lock the project first for multi-message operations.
	project = message_doc(name, "write").project
	frappe.db.get_value("Project", project, for_update=True)
	return message_doc(name, "write", lock=True)


def message_summary(row: dict, states: dict, people: dict, admin: bool, excerpt: str | None = None) -> dict:
	state = states.get(row["name"], {})
	last_read = state.get("last_read_at")
	activity = get_datetime(row.get("last_activity_at") or row["creation"])
	owner = row["owner"]
	return {
		"name": row["name"],
		"title": row["title"],
		"project": row["project"],
		"category": row["category"] or "",
		"is_pinned": bool(cint(row["is_pinned"])),
		"is_archived": bool(cint(row["is_archived"])),
		"summary": summary(plain_text(row.get("content"))),
		"match_excerpt": excerpt,
		"tags": tags_from_value(row.get("_user_tags")),
		"owner": owner,
		"author": people.get(owner) or {"name": owner, "full_name": None, "user_image": None},
		"creation": timestamp(row["creation"]),
		"modified": timestamp(row["modified"]),
		"last_activity_at": timestamp(activity),
		"edited_at": timestamp(row["edited_at"]) if row.get("edited_at") else None,
		"comment_count": cint(row["comment_count"]),
		"is_unread": not last_read or activity > last_read,
		"unread_comment_count": state.get("unread_comment_count", 0),
		"previous_last_read_at": timestamp(last_read) if last_read else None,
		"can_delete": admin or owner == frappe.session.user,
	}


def message_detail(doc) -> dict:
	row = doc.as_dict()
	row["_user_tags"] = frappe.db.get_value(doc.doctype, doc.name, "_user_tags")
	following = followers(doc.name) & set(project_users(doc.project))
	people = people_details(following | {doc.owner})
	write = bool(doc.has_permission("write"))
	attachments = frappe.get_all(
		"File",
		filters={"attached_to_doctype": doc.doctype, "attached_to_name": doc.name},
		fields=["name", "file_name", "file_url", "file_size", "file_type", "is_private", "attached_to_field"],
		order_by="creation asc",
	)
	return {
		**message_summary(row, read_states([doc.name]), people, is_envision_admin()),
		"content": doc.content,
		"project_name": frappe.db.get_value("Project", doc.project, "project_name"),
		"archived_at": timestamp(doc.archived_at) if doc.archived_at else None,
		"can_write": write,
		"can_edit": write and not doc.is_archived and can_manage(doc.owner),
		"can_pin": write and not doc.is_archived,
		"can_archive": write,
		"can_delete": can_manage(doc.owner) and bool(doc.has_permission("delete")),
		"is_following": frappe.session.user in following,
		"followers": [people[user] for user in sorted(following) if user in people],
		"attachments": [file for file in attachments if file.attached_to_field != INLINE_IMAGE_MARK],
	}


def tags_from_value(value: str | None) -> list[str]:
	# As on Tasks: get_tags() on some hosts loses the first tag if the cached
	# column does not have a leading comma.
	return [tag for tag in (value or "").split(",") if tag]


def replace_tags(doc, tags: list[str]) -> None:
	current = tags_from_value(frappe.db.get_value(doc.doctype, doc.name, "_user_tags"))
	wanted = {tag.casefold() for tag in tags}
	for tag in current:
		if tag.casefold() not in wanted:
			doc.remove_tag(tag)
	have = {tag.casefold() for tag in current}
	for tag in tags:
		if tag.casefold() not in have:
			doc.add_tag(tag)


def delete_project_messages(project: str) -> None:
	"""Called by Project.on_trash before Frappe checks linked records."""
	for name in frappe.get_all("Board Message", filters={"project": project}, pluck="name"):
		frappe.delete_doc("Board Message", name, ignore_permissions=True, delete_permanently=True)
