import html
from datetime import UTC, datetime, timedelta
from typing import Literal, NoReturn, TypedDict
from zoneinfo import ZoneInfo

import frappe
from frappe import _
from frappe.query_builder import Case, DocType, Order
from frappe.query_builder.functions import Coalesce, Count, Max, Min, Sum
from frappe.query_builder.utils import execute_query
from frappe.utils import cint, get_system_timezone, strip_html
from pypika.queries import QueryBuilder
from pypika.terms import Criterion

from setu.access import envision_endpoint, is_envision_admin, member_projects
from setu.api.timeline import people_details, timestamp
from setu.envision.doctype.envision_inbox_snooze.envision_inbox_snooze import (
	SNOOZE,
	can_undo,
	locked_snooze,
	move_snooze,
	restore_snooze,
	set_snooze,
	utc_now,
)

# Envision's Inbox (Paper: 10 — Inbox, 10b — Inbox: Empty): the Notification
# Log rows Frappe already writes for the session user, on Envision records
# only. Assigning someone (Frappe's assign_to), removing an assignment and
# @mentioning someone in a comment each write one; nothing here writes them.
#
# - Tasks (milestones included), Board Messages and Projects count only on an
#   Envision-enabled Project; Envision Modules and Links always are.
# - The scope is applied in SQL, so pages and the counts stay exact.
# - The list shows every row, but the counts are of records: three unread
#   rows on one Task are one thing to open.
# - Opening a record marks its rows read (mark_record_read), as Gameplan's
#   track_visit does; mark_all_read clears the Inbox, and only the Inbox.
# - A snoozed row (Envision Inbox Snooze) is pending until its time: only the
#   Snoozed filter lists it, no unread count has it and no read reaches it.
#   From then on it is back, unread whatever its log says, and newest by the
#   time it returned. Reading it here removes the snooze. Its time is kept and
#   compared in UTC, so every ``now`` here is ``utc_now()``. The Notification Log
#   itself is never changed by a snooze, so Desk's bell is unaffected.

INBOX_DOCTYPES = ("Task", "Project", "Envision Module", "Envision Link", "Board Message")
ALWAYS_ENVISION = ("Envision Module", "Envision Link")

# Rows per page are capped, as a whitelisted method takes any number.
MAX_PAGE_LENGTH = 100

# The realtime event other tabs refresh their counts on.
INBOX_EVENT = "envision_inbox"

InboxRecordKind = Literal["task", "milestone", "module", "link", "project", "message"]

# The Inbox's filter chips (Paper: 10c): every row, one type's, or those
# snoozed for later.
InboxFilter = Literal["all", "assigned", "mentions", "snoozed"]

FILTER_TYPES: dict[InboxFilter, str] = {"assigned": "Assignment", "mentions": "Mention"}

RECORD_KINDS: dict[str, InboxRecordKind] = {
	"Envision Module": "module",
	"Envision Link": "link",
	"Project": "project",
	"Board Message": "message",
}

# How far ahead a notification can be snoozed. The page's calendar offers 90
# days; the rest is for the time of day, and an hour the clocks may go back.
MAX_SNOOZE = timedelta(days=91, hours=1)

LOG = DocType("Notification Log")
SNOOZED = DocType(SNOOZE)
TASK = DocType("Task")
MODULE = DocType("Envision Module")
LINK = DocType("Envision Link")
MESSAGE = DocType("Board Message")
PROJECT = DocType("Project")


class InboxPerson(TypedDict):
	name: str
	full_name: str | None
	user_image: str | None


class InboxRecord(TypedDict):
	kind: InboxRecordKind
	name: str
	# None once the record is gone: the row shows, without a link.
	title: str | None
	project: str | None
	project_title: str | None
	# The Task's status as it is now, for tasks and milestones only.
	status: str | None


class InboxItem(TypedDict):
	name: str
	type: str
	# False too for a row back from a snooze, until it is read here.
	read: bool
	creation: str
	# When a snoozed row returns, or returned; None when it is not snoozed.
	snoozed_until: str | None
	# Whether that time has come: the row is back in the Inbox.
	returned: bool
	# What the list is sorted by: when it returned, otherwise its creation.
	activity_at: str
	summary: str
	# Plain text of a mention or board alert.
	excerpt: str | None
	actor: InboxPerson | None
	record: InboxRecord
	# The Comment a mention or reply came from, for the page to scroll to; None
	# for anything else, or for rows Frappe wrote before it recorded it.
	comment: str | None


class InboxPage(TypedDict):
	items: list[InboxItem]
	has_more: bool


class InboxCounts(TypedDict):
	# Records with anything unread (the sidebar badge).
	unread: int
	# Records with an unread assignment, and with an unread mention.
	assigned: int
	mentions: int
	# Notifications snoozed for later (rows, not records).
	snoozed: int
	# Seconds until the next of them returns, None with none. Not a time, so a
	# browser whose clock is off still refreshes when it is due.
	next_return_in: float | None


class InboxSnooze(TypedDict):
	"""What a snooze, reschedule, unsnooze or undo left."""

	notification: str
	# False when there was nothing to do, or another tab got there first.
	changed: bool
	snoozed_until: str | None
	# Whether that time has come, as an item's.
	returned: bool
	# Undoes this change, for a few minutes; None when nothing changed, and for
	# an undo.
	undo: str | None


class InboxRow(TypedDict):
	name: str
	type: str
	read: int
	creation: datetime
	returns_at_utc: datetime | None
	subject: str | None
	email_content: str | None
	from_user: str | None
	document_type: str
	document_name: str
	source_doctype: str | None
	source_name: str | None
	is_milestone: int | None
	task_title: str | None
	task_status: str | None
	module_title: str | None
	link_title: str | None
	message_title: str | None
	project: str | None
	project_title: str | None


@frappe.whitelist()
@envision_endpoint("user")
def list_inbox(
	start: int = 0,
	limit: int = 30,
	filter: InboxFilter = "all",
	unread_only: bool = False,
	project: str | None = None,
) -> InboxPage:
	"""The session user's Inbox, unread first, then newest first, one page at
	a time. ``snoozed`` lists the rows waiting to return instead, soonest first.

	- Unread rows lead every page that has them, so the page's Unread and
	  Earlier sections never interleave as "Load more" adds rows.
	- ``filter``, ``unread_only`` and ``project`` narrow the rows in SQL,
	  so pages stay full and ``has_more`` exact. ``unread_only`` does not apply
	  to snoozed rows, which all return unread.
	- Ties are broken by name, so no row falls between two pages.
	- ``has_more`` says whether "Load more" has anything left to show: one
	  row past the page is read to tell.
	"""
	start = max(start, 0)
	limit = min(max(limit, 1), MAX_PAGE_LENGTH)
	now = utc_now()
	if filter == "snoozed":
		query = inbox_query(project).where(is_pending(now)).orderby(SNOOZED.returns_at_utc, order=Order.asc)
	else:
		query = inbox_query(project).where(is_active(now))
		if filter != "all":
			query = query.where(LOG.type == FILTER_TYPES[filter])
		if unread_only:
			query = query.where(is_unread())
		# An active row's snooze, if any, is over: that is when it came back.
		# In the site's time, as creation is; UTC settles the hour that repeats.
		query = (
			query.orderby(Case().when(is_unread(), 0).else_(1), order=Order.asc)
			.orderby(Coalesce(SNOOZED.returns_at_local, LOG.creation), order=Order.desc)
			.orderby(SNOOZED.returns_at_utc, order=Order.desc)
		)
	rows: list[InboxRow] = execute_query(
		with_item_fields(query).orderby(LOG.name, order=Order.asc).limit(limit + 1).offset(start),
		as_dict=True,
	)
	return {
		"items": inbox_items(rows[:limit], now),
		"has_more": len(rows) > limit,
	}


def inbox_item_for(notification: str, now: datetime) -> InboxItem | None:
	"""One of the session user's Inbox rows as ``list_inbox`` would show it,
	snoozed for later or not; None when it is gone or outside their Inbox. For
	server code (setu.push.deliver), which checks Envision access itself."""
	rows: list[InboxRow] = execute_query(
		with_item_fields(inbox_query().where(LOG.name == notification)), as_dict=True
	)
	return inbox_items(rows, now)[0] if rows else None


@frappe.whitelist()
@envision_endpoint("user")
def inbox_counts(project: str | None = None) -> InboxCounts:
	"""How many records the session user has unread Inbox items on: all of
	them (the sidebar badge), and those with an unread assignment or mention.
	With ``project``, only that Project's (the page's chips, under its
	project filter). Also how many are snoozed, and when the next returns.

	One query for the unread: the rows are grouped by record first, each
	group flagged for what it holds, then the groups are counted. A record
	counts once however many of its rows are unread. ``COUNT(DISTINCT a, b)`` would
	say the same in one step, but only MariaDB takes it; this runs on
	Postgres too.
	"""
	now = utc_now()
	records = (
		inbox_query(project)
		.select(
			Max(Case().when(LOG.type == "Assignment", 1).else_(0)).as_("assigned"),
			Max(Case().when(LOG.type == "Mention", 1).else_(0)).as_("mentions"),
		)
		.where(is_active(now))
		.where(is_unread())
		.groupby(LOG.document_type, LOG.document_name)
		.as_("records")
	)
	# SUM comes back a float on MariaDB (Frappe reads DECIMAL as float), and
	# NULL with no records, hence the COALESCE and the int().
	rows: list[tuple[int, float, float]] = (
		frappe.qb.from_(records)
		.select(
			Count("*"),
			Coalesce(Sum(records.assigned), 0),
			Coalesce(Sum(records.mentions), 0),
		)
		.run()
	)
	unread, assigned, mentions = rows[0]
	pending: list[tuple[int, datetime | None]] = execute_query(
		inbox_query(project).where(is_pending(now)).select(Count("*"), Min(SNOOZED.returns_at_utc))
	)
	snoozed, next_return = pending[0]
	return {
		"unread": unread,
		"assigned": int(assigned),
		"mentions": int(mentions),
		"snoozed": snoozed,
		"next_return_in": (next_return - now).total_seconds() if next_return else None,
	}


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def mark_record_read(document_type: str, document_name: str) -> InboxCounts:
	"""Mark the session user's Inbox items on one record read, as its page
	opens, and return the counts left.

	Rows snoozed for later are left alone: opening the Task today does not
	cancel tomorrow's return. So are rows outside the Inbox's scope, on a
	project the user cannot open or one that is not Envision's. When anything
	changed, the user's other tabs are told the new counts after the commit.
	"""
	if document_type not in INBOX_DOCTYPES:
		frappe.throw(_("The Inbox has no items on {0}").format(document_type), frappe.ValidationError)
	if document_type == "Board Message":
		frappe.get_doc("Board Message", document_name).check_permission("read")
	now = utc_now()
	names: list[str] = execute_query(
		inbox_query()
		.select(LOG.name)
		.where(LOG.document_type == document_type)
		.where(LOG.document_name == document_name)
		.where(is_active(now))
		.where(is_unread()),
		pluck=True,
	)
	# A read-only request (e.g. during maintenance) cannot write.
	if frappe.flags.read_only or not names:
		return inbox_counts()
	read_rows(names, now)
	return publish_counts()


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def mark_all_read(project: str | None = None) -> InboxCounts:
	"""Mark every Inbox item the session user has not opened read, or only
	``project``'s (the page's project filter), and return the counts left
	under the same scope.

	Frappe's own ``mark_all_as_read`` would clear the user's notifications
	from other apps too. The Inbox's scope lives in its joins, so its unread
	rows are picked first, then updated by name, as ``mark_record_read`` does.
	Rows snoozed for later stay snoozed.
	"""
	now = utc_now()
	names: list[str] = execute_query(
		inbox_query(project).select(LOG.name).where(is_active(now)).where(is_unread()), pluck=True
	)
	# A read-only request (e.g. during maintenance) cannot write.
	if frappe.flags.read_only or not names:
		return inbox_counts(project)
	read_rows(names, now)
	# The other tabs are told the badge's counts, every project's.
	publish_counts()
	return inbox_counts(project)


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def snooze_notification(notification: str, until: str) -> InboxSnooze:
	"""Hide one of the session user's notifications until ``until``, an ISO
	datetime with its offset, or move a snoozed one to it. Sending the same
	time again changes nothing.

	Only that notification: others on the same record stay, and so does the
	record's own unread count if any of them is unread.
	"""
	at = parse_instant(until)
	now = utc_now()
	if at <= now:
		refuse(_("Pick a time in the future."))
	if at > now + MAX_SNOOZE:
		refuse(_("Pick a time in the next 90 days."))
	require_kept_until(lock_inbox_row(notification), at)
	return snooze_result(notification, at, set_snooze(notification, at))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def unsnooze_notification(notification: str) -> InboxSnooze:
	"""Bring a snoozed notification back now, unread, as it would have been at
	its time. One that is already back, or was never snoozed, is left as is."""
	lock_inbox_row(notification)
	row = locked_snooze(notification)
	now = utc_now()
	if row is None:
		return snooze_result(notification, None, None)
	if row.returns_at_utc <= now:
		return snooze_result(notification, row.returns_at_utc, None)
	# Brought back by hand, so its return is not also pushed to their devices.
	return snooze_result(notification, now, move_snooze(row, now, by_hand=True))


@frappe.whitelist(methods=["POST"])
@envision_endpoint("user")
def undo_snooze(notification: str, undo: str) -> InboxSnooze:
	"""Put a notification back as it was before the snooze, reschedule or
	unsnooze that returned ``undo``: at the time it had, or not snoozed, with
	its own read state showing again.

	The time comes from the row, never from the caller. ``changed`` is False,
	and nothing happens, once the undo is used or too old, or after a
	reschedule or a read since, in any tab: those win.
	"""
	created = lock_inbox_row(notification)
	row = locked_snooze(notification)
	if row is None or not can_undo(row, undo):
		return snooze_result(notification, row.returns_at_utc if row else None, None)
	previous = row.undo_returns_at_utc
	if previous and previous > utc_now():
		# Allowed when it was picked; Log Settings may have changed since.
		require_kept_until(created, previous)
	restore_snooze(row)
	publish_counts()
	return {**snooze_result(notification, previous, None), "changed": True}


def refuse(message: str, exc: type[Exception] = frappe.ValidationError) -> NoReturn:
	"""``frappe.throw``, which is not declared to always raise."""
	frappe.throw(message, exc)
	raise exc(message)


def parse_instant(value: str) -> datetime:
	"""An ISO datetime with its offset, in UTC as a snooze stores it. Without
	an offset it would mean a different time to the server than to the person
	who picked it, so it is refused."""
	try:
		at = datetime.fromisoformat(value)
		if at.utcoffset() is not None:
			return at.astimezone(UTC).replace(tzinfo=None)
	except ValueError, OverflowError:
		pass
	refuse(_("The snooze time is not valid."))


def utc_timestamp(at_utc: datetime) -> str:
	"""A stored UTC time as an ISO datetime with its offset."""
	return at_utc.replace(tzinfo=UTC).isoformat()


def lock_inbox_row(notification: str) -> datetime:
	"""The creation, in the site's time, of one of the session user's Inbox
	rows, snoozed or not. Someone else's, or one on a project they cannot open,
	reads as not there.

	Its Notification Log is locked until the commit, before its snooze is
	touched and as the reads do, so two tabs changing the same notification take
	turns instead of deadlocking.
	"""
	created: list[datetime] = execute_query(
		inbox_query().select(LOG.creation).where(LOG.name == notification), pluck=True
	)
	if not created or not frappe.db.get_value("Notification Log", notification, "name", for_update=True):
		refuse(_("This notification is no longer in your Inbox."), frappe.DoesNotExistError)
	return created[0]


def require_kept_until(created: datetime, at_utc: datetime) -> None:
	"""Refuse a return time by which Log Settings will have cleared a
	Notification Log created at ``created``, in the site's time: it would never
	come back. Frappe keeps them all unless the site asks otherwise."""
	days = cint(
		frappe.db.get_value(
			"Logs To Clear", {"parent": "Log Settings", "ref_doctype": "Notification Log"}, "days"
		)
	)
	if not days:
		return
	cleared = (created + timedelta(days=days)).replace(tzinfo=ZoneInfo(get_system_timezone()))
	if at_utc >= cleared.astimezone(UTC).replace(tzinfo=None):
		refuse(_("This site clears old notifications, and this one goes before then. Pick an earlier time."))


def snooze_result(notification: str, at_utc: datetime | None, undo: str | None) -> InboxSnooze:
	"""What a change left; without its ``undo`` token, that nothing changed."""
	if undo:
		publish_counts()
	return {
		"notification": notification,
		"changed": undo is not None,
		"snoozed_until": utc_timestamp(at_utc) if at_utc else None,
		"returned": at_utc is not None and at_utc <= utc_now(),
		"undo": undo,
	}


def publish_counts() -> InboxCounts:
	"""Tell the session user's tabs, after the commit, that their Inbox
	changed; returns every project's counts."""
	counts = inbox_counts()
	frappe.publish_realtime(INBOX_EVENT, dict(counts), user=frappe.session.user, after_commit=True)
	return counts


def read_rows(names: list[str], now: datetime) -> None:
	"""Mark the session user's rows read, with ``modified`` left as it was, as
	Frappe's own ``mark_all_as_read``.

	Snoozes over by ``now`` are removed with them. The time is checked again as
	they are: a row another tab snoozed again meanwhile keeps its new time, and
	still returns unread.
	"""
	user = frappe.session.user
	frappe.db.set_value(
		"Notification Log",
		{"name": ("in", names), "for_user": user, "read": 0},
		"read",
		1,
		update_modified=False,
	)
	frappe.db.delete(SNOOZE, {"user": user, "notification_log": ("in", names), "returns_at_utc": ("<=", now)})


def with_snooze(query: QueryBuilder) -> QueryBuilder:
	"""``query`` on LOG with the session user's snooze of each row, if any."""
	return query.left_join(SNOOZED).on(
		(SNOOZED.notification_log == LOG.name) & (SNOOZED.user == frappe.session.user)
	)


def is_pending(now: datetime) -> Criterion:
	"""Snoozed for later. Needs ``with_snooze``, as the two below."""
	return SNOOZED.returns_at_utc > now


def is_active(now: datetime) -> Criterion:
	"""In the Inbox: never snoozed, or back from it."""
	return SNOOZED.name.isnull() | (SNOOZED.returns_at_utc <= now)


def is_unread() -> Criterion:
	"""Of active rows: unread in Frappe, or back from a snooze and not read
	here since, even if it was read before."""
	return (LOG.read == 0) | SNOOZED.name.isnotnull()


def inbox_query(project: str | None = None) -> QueryBuilder:
	"""The session user's Notification Log rows on Envision records, joined to
	the record and its Project for the scope and the titles; with
	``project``, that Project's only. Snoozed rows are included: callers pick
	theirs with ``is_active`` or ``is_pending``.

	The user is filtered explicitly: Notification Log's permission query
	limits rows to ``for_user``, but the query builder does not apply it and
	Administrator would bypass it anyway. Members see only their projects'
	rows; Envision Administrators see every Envision project's.
	"""
	query = (
		with_snooze(frappe.qb.from_(LOG))
		.left_join(TASK)
		.on((LOG.document_type == "Task") & (TASK.name == LOG.document_name))
		.left_join(MODULE)
		.on((LOG.document_type == "Envision Module") & (MODULE.name == LOG.document_name))
		.left_join(LINK)
		.on((LOG.document_type == "Envision Link") & (LINK.name == LOG.document_name))
		.left_join(MESSAGE)
		.on((LOG.document_type == "Board Message") & (MESSAGE.name == LOG.document_name))
		.left_join(PROJECT)
		.on(
			PROJECT.name
			== Coalesce(
				TASK.project,
				MODULE.project,
				LINK.project,
				MESSAGE.project,
				Case().when(LOG.document_type == "Project", LOG.document_name),
			)
		)
		.where(LOG.for_user == frappe.session.user)
		.where(LOG.document_type.isin(INBOX_DOCTYPES))
		.where(LOG.document_type.isin(ALWAYS_ENVISION) | (PROJECT.envision_enabled == 1))
	)
	if not is_envision_admin():
		# Layer 2: someone removed from a project stops seeing and counting
		# its rows. Modules and Links always have a project, so this covers
		# them too.
		projects = list(member_projects())
		# No projects: a row's name is never null, so nothing matches.
		query = query.where(PROJECT.name.isin(projects) if projects else LOG.name.isnull())
	if project:
		query = query.where(PROJECT.name == project)
	return query


def with_item_fields(query: QueryBuilder) -> QueryBuilder:
	"""``inbox_query`` with the columns ``inbox_items`` reads (InboxRow)."""
	return query.select(
		LOG.name,
		LOG.type,
		LOG.read,
		LOG.creation,
		SNOOZED.returns_at_utc,
		LOG.subject,
		LOG.email_content,
		LOG.from_user,
		LOG.document_type,
		LOG.document_name,
		LOG.source_doctype,
		LOG.source_name,
		TASK.is_milestone,
		TASK.subject.as_("task_title"),
		TASK.status.as_("task_status"),
		MODULE.module_name.as_("module_title"),
		LINK.link_name.as_("link_title"),
		MESSAGE.title.as_("message_title"),
		PROJECT.name.as_("project"),
		PROJECT.project_name.as_("project_title"),
	)


def inbox_items(rows: list[InboxRow], now: datetime) -> list[InboxItem]:
	"""Inbox rows as the page shows them, with who caused each."""
	actors = {user for user in (row["from_user"] for row in rows) if user is not None}
	people = {name: inbox_person(user) for name, user in people_details(actors).items()}
	return [inbox_item(row, people, now) for row in rows]


def inbox_item(row: InboxRow, people: dict[str, InboxPerson], now: datetime) -> InboxItem:
	"""One Inbox row as the page shows it.

	The summary is Frappe's own subject ("Aarav assigned a new task …"),
	already translated, as plain text: its markup is only bold names.
	"""
	until = row["returns_at_utc"]
	returned = until is not None and until <= now
	return {
		"name": row["name"],
		"type": row["type"],
		"read": bool(row["read"]) and not returned,
		"creation": timestamp(row["creation"]),
		"snoozed_until": utc_timestamp(until) if until else None,
		"returned": returned,
		"activity_at": utc_timestamp(until) if until and returned else timestamp(row["creation"]),
		"summary": plain_text(row["subject"]),
		"excerpt": inbox_excerpt(row),
		"actor": people.get(row["from_user"]) if row["from_user"] else None,
		"record": inbox_record(row),
		"comment": row["source_name"] if row["source_doctype"] == "Comment" else None,
	}


def inbox_excerpt(row: InboxRow) -> str | None:
	"""Mention text or the excerpt saved by a board post/reply alert."""
	if row["type"] != "Mention" and not (row["type"] == "Alert" and row["document_type"] == "Board Message"):
		return None
	return plain_text(row["email_content"]) or None


def plain_text(markup: str | None) -> str:
	return html.unescape(strip_html(markup or "")).strip()


def inbox_person(user: dict) -> InboxPerson:
	return {"name": user["name"], "full_name": user["full_name"], "user_image": user["user_image"]}


def inbox_record(row: InboxRow) -> InboxRecord:
	"""The record an Inbox row opens, with what its page's route needs."""
	document_type = row["document_type"]
	status = None
	if document_type == "Task":
		kind: InboxRecordKind = "milestone" if row["is_milestone"] else "task"
		title = row["task_title"]
		# None too once the Task is gone, as the join finds nothing.
		status = row["task_status"]
	else:
		kind = RECORD_KINDS[document_type]
		title = {
			"module": row["module_title"],
			"link": row["link_title"],
			"message": row["message_title"],
			"project": row["project_title"],
		}[kind]
	return {
		"kind": kind,
		"name": row["document_name"],
		"title": title,
		"project": row["project"],
		"project_title": row["project_title"],
		"status": status,
	}
