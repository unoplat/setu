"""What is pushed to a user's devices, and when.

Notification Log is the trigger and the Inbox (setu.api.inbox) is the judge:
nothing is pushed that the recipient would not find there, active and unread.

- A new row (``on_notification_insert``): a mention, a board alert, or an
  assignment. Frappe writes the same type for an assignment and for its
  removal, so one is pushed only while the recipient still holds it.
- A row back from a snooze (``push_returned``), whatever its type.

Each device gets a job of its own, so a retry never repeats on the others. The
job carries names only and decides everything again when it runs, as the
recipient, and before every retry: by then the notification may be read,
snoozed or deleted, the project left, or the device someone else's.

Pushes are best effort. No failure here may reach the change that caused the
notification, and none is raised or logged with a traceback's values: those
hold a device's address and keys.
"""

import random
import time
import traceback
from collections.abc import Iterable
from datetime import datetime, timedelta
from functools import partial
from typing import Literal, TypedDict
from urllib.parse import quote

import frappe
from frappe import _
from frappe.desk.doctype.notification_settings.notification_settings import is_notifications_enabled
from frappe.query_builder import DocType
from frappe.query_builder.utils import execute_query
from frappe.translate import get_user_lang

from setu.access import clear_member_projects_cache, has_envision_access
from setu.api.inbox import INBOX_DOCTYPES, InboxItem, InboxRecordKind, inbox_counts, inbox_item_for
from setu.envision.doctype.envision_inbox_snooze.envision_inbox_snooze import SNOOZE, utc_now
from setu.envision.doctype.envision_push_device.envision_push_device import PUSH_DEVICE

# setu.push.client and setu.push.devices are imported where they send: this
# module loads on every notification, which must not depend on their packages.

INBOX_URL = "/envision/inbox"

# Each record's page under its project (frontend/src/lib/inbox.ts, inboxLink).
RECORD_PATHS: dict[InboxRecordKind, str] = {
	"task": "tasks",
	"milestone": "milestones",
	"module": "modules",
	"message": "messages",
	"link": "links",
}

# Seconds before the second and third attempts, plus up to as much jitter.
RETRY_DELAYS = (2, 8)
JOB_TIMEOUT = 120

# A return the scheduler missed by more than this is old news.
RETURN_WINDOW = timedelta(hours=1)

# frappe.local attribute: a job could not be queued in this request or job.
QUEUE_DOWN_LOCAL = "envision_push_queue_down"


class PushPayload(TypedDict):
	"""What setu/push/service_worker.js reads."""

	v: Literal[1]
	id: str
	title: str
	body: str
	url: str
	tag: str
	unread: int


# Triggers


def on_notification_insert(doc, method=None) -> None:
	"""Notification Log ``after_insert``: push it to the recipient's devices
	once this transaction commits."""
	flags = frappe.flags
	if flags.in_install or flags.in_migrate or flags.in_patch or flags.in_import:
		return
	if not doc.for_user or not is_pushed_when_new(doc.type, doc.document_type):
		return
	# New code can serve requests before its migration has made the table, and
	# on Postgres a failed query would take the whole transaction with it.
	if not frappe.db.table_exists(PUSH_DEVICE):
		return
	devices = frappe.get_all(PUSH_DEVICE, filters={"user": doc.for_user}, pluck="name")
	if devices:
		frappe.db.after_commit.add(partial(_enqueue_committed, devices, doc.name, returned=False))


def is_pushed_when_new(type: str | None, document_type: str | None) -> bool:
	if document_type not in INBOX_DOCTYPES:
		return False
	return type in ("Mention", "Assignment") or (type == "Alert" and document_type == "Board Message")


def push_returned() -> None:
	"""Every five minutes: push the notifications whose snooze has ended.

	Each is marked and committed before its jobs are queued, so a return is
	pushed at most once even if this stops in between.
	"""
	if not frappe.db.table_exists(PUSH_DEVICE):
		return
	for snooze, (log, returns_at, devices) in returned_snoozes(utc_now()).items():
		if claim_return(snooze, returns_at) and not _enqueue_committed(devices, log, returned=True):
			# The rest stay unmarked, for the next run.
			return


def returned_snoozes(now: datetime) -> dict[str, tuple[str, datetime, list[str]]]:
	"""Snoozes over by ``now`` and not handled yet, soonest first: the log, the
	time it returned and its user's devices. Users without one are left out, and
	so is a device turned on since: it did not miss anything."""
	Snoozed = DocType(SNOOZE)
	Device = DocType(PUSH_DEVICE)
	rows: list[tuple[str, str, datetime, str]] = execute_query(
		frappe.qb.from_(Snoozed)
		.inner_join(Device)
		.on((Device.user == Snoozed.user) & (Device.creation <= Snoozed.returns_at_local))
		.select(Snoozed.name, Snoozed.notification_log, Snoozed.returns_at_utc, Device.name)
		.where((Snoozed.returns_at_utc > now - RETURN_WINDOW) & (Snoozed.returns_at_utc <= now))
		.where(
			Snoozed.pushed_return_at_utc.isnull() | (Snoozed.pushed_return_at_utc != Snoozed.returns_at_utc)
		)
		.orderby(Snoozed.returns_at_utc)
		.orderby(Snoozed.name)
	)
	found: dict[str, tuple[str, datetime, list[str]]] = {}
	for snooze, log, returns_at, device in rows:
		found.setdefault(snooze, (log, returns_at, []))[2].append(device)
	return found


def claim_return(snooze: str, returns_at: datetime) -> bool:
	"""Mark one return handled, and commit. False when another run did, or the
	user moved, read or undid the snooze since it was listed.

	One row per transaction: the Inbox locks a user's snoozes in its own order,
	and holding several here could deadlock with it.
	"""
	try:
		# Ends the last read, so this one sees, and locks, the row as it is now.
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		row = frappe.db.get_value(
			SNOOZE, snooze, ["returns_at_utc", "pushed_return_at_utc"], as_dict=True, for_update=True
		)
		claimed = bool(row) and row.returns_at_utc == returns_at and row.pushed_return_at_utc != returns_at
		if claimed:
			frappe.db.set_value(SNOOZE, snooze, "pushed_return_at_utc", returns_at, update_modified=False)
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		return claimed
	except Exception as exc:
		# A lock or a concurrent change: the next run looks again.
		frappe.db.rollback()
		log_failure("could not mark a returned notification", exc)
		return False


def _enqueue_committed(devices: Iterable[str], log: str, *, returned: bool) -> bool:
	"""Queue one job per device, after the commit. False when the queue is down
	or full. Never raises: the notification is already saved.

	Frappe waits seconds for a missing Redis on every call, so after one
	failure this request or job does not try again.
	"""
	if getattr(frappe.local, QUEUE_DOWN_LOCAL, False):
		return False
	try:
		for device in devices:
			frappe.enqueue(
				"setu.push.deliver.deliver",
				queue="short",
				timeout=JOB_TIMEOUT,
				device=device,
				log=log,
				returned=returned,
			)
	except Exception as exc:
		if isinstance(exc, frappe.QueueOverloaded):
			# frappe.throw left its message for this response to show.
			frappe.clear_last_message()
		setattr(frappe.local, QUEUE_DOWN_LOCAL, True)
		log_failure("could not queue a push", exc)
		return False
	return True


# Delivery


def deliver(device: str, log: str, returned: bool = False) -> None:
	"""Background job: push notification ``log`` to one ``device``, if its user
	should still get it. Queued as whoever caused the notification.

	It retries here, not through Frappe's job retry, which writes the values in
	scope to the Error Log when it gives up.
	"""
	try:
		_deliver(device, log, returned)
	except Exception as exc:
		frappe.db.rollback()
		log_failure("a push failed", exc)


def _deliver(device: str, log: str, returned: bool) -> None:
	from setu.push.client import DeviceKeys, send
	from setu.push.devices import delete_gone

	for delay in (*RETRY_DELAYS, None):
		row = frappe.db.get_value(PUSH_DEVICE, device, ["user", "endpoint", "p256dh", "auth"], as_dict=True)
		if not row:
			return
		payload = payload_for(row.user, log, returned)
		if payload is None:
			return
		# What was read above is not held open through the request, nor through
		# the wait after it, and the next attempt reads afresh.
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		keys = DeviceKeys(row.endpoint, row.p256dh, row.auth)
		# "high" is for what a person should see now; "normal" waits until a
		# sleeping phone wakes. The topic lets a return replace the first push
		# if the device has not received it yet.
		result = send(keys, dict(payload), urgency="high", topic=log)
		if result == "gone":
			delete_gone(device)
		if result != "retry" or delay is None:
			return
		frappe.db.commit()  # nosemgrep: frappe-manual-commit
		time.sleep(delay + random.uniform(0, delay))


def payload_for(user: str, log: str, returned: bool) -> PushPayload | None:
	"""What to push to ``user`` about ``log``, or None when they should not get
	it now. The rest of the job runs as ``user``: the Inbox reads the session."""
	# Only in a job, and only the device's own user from its row: never a request's choice.
	frappe.set_user(user)  # nosemgrep: frappe-setuser
	# Kept by set_user, and a retry must see a membership removed meanwhile.
	clear_member_projects_cache(user)
	frappe.local.lang = get_user_lang(user)
	row = frappe.db.get_value(
		"Notification Log", log, ["for_user", "document_type", "document_name", "creation"], as_dict=True
	)
	# The device may have been registered by someone else since.
	if not row or row.for_user != user:
		return None
	# Board alerts are inserted whatever Notification Settings says.
	if not has_envision_access(user) or not is_notifications_enabled(user):
		return None
	item = inbox_item_for(log, utc_now())
	if item is None or item["read"]:
		return None
	if returned:
		# Read, undone or snoozed again since.
		if not item["returned"]:
			return None
	elif item["snoozed_until"]:
		# Snoozed before this ran: its return is pushed instead.
		return None
	elif item["type"] == "Assignment" and not holds_assignment(user, row):
		return None
	title, body = push_text(item)
	return {
		"v": 1,
		"id": log,
		"title": title,
		"body": body,
		"url": record_url(item),
		"tag": log,
		"unread": inbox_counts()["unread"],
	}


def holds_assignment(user: str, log) -> bool:
	"""Whether ``user`` is still assigned, since before ``log``: a removal
	followed by a new assignment is not announced twice."""
	return bool(
		frappe.db.exists(
			"ToDo",
			{
				"reference_type": log.document_type,
				"reference_name": log.document_name,
				"allocated_to": user,
				"status": "Open",
				"creation": ("<=", log.creation),
			},
		)
	)


def push_text(item: InboxItem) -> tuple[str, str]:
	"""The notification's title and body, in the recipient's language. The
	summary is Frappe's sentence, in the language it was stored in."""
	record_title = stored_title(item["record"]["title"])
	excerpt = item["excerpt"] or ""
	person = item["actor"]
	actor = (person["full_name"] or person["name"]) if person else None
	if item["type"] == "Mention" and actor:
		body = "\n".join(part for part in (record_title, excerpt) if part)
		return _("{0} mentioned you").format(actor), body
	if item["type"] == "Alert" and item["record"]["kind"] == "message":
		return item["summary"], ": ".join(part for part in (actor, excerpt) if part)
	return record_title or _("Envision"), item["summary"]


def stored_title(title: str | None) -> str:
	"""Frappe escapes these three in a title that had markup in it, and leaves
	any other as typed: a full unescape would turn "Terms&regulations" into
	"Terms®ulations"."""
	return (title or "").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")


def record_url(item: InboxItem) -> str:
	"""Where the row opens: ``inboxLink`` in frontend/src/lib/inbox.ts, or the
	Inbox once the record is gone."""
	record = item["record"]
	if record["title"] is None or record["project"] is None:
		return INBOX_URL
	url = f"/envision/projects/{quote(record['project'], safe='')}"
	if record["kind"] == "project":
		return url
	url += f"/{RECORD_PATHS[record['kind']]}/{quote(record['name'], safe='')}"
	return f"{url}#comment-{quote(item['comment'], safe='')}" if item["comment"] else url


def log_failure(summary: str, exc: Exception) -> None:
	"""Where it failed and the error's type, never its message or a value: a
	connection error's message holds the device's address."""
	where = "".join(traceback.format_tb(exc.__traceback__))
	frappe.logger("envision.push").warning(f"Push: {summary}: {type(exc).__name__}\n{where}")
