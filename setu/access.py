"""Access control for Envision: who may use the app, and which projects.

Layer 1 (app-level). Envision is opt-in for internal ERPNext users
(``System User``): a signed-in user can open Envision and call its APIs only if
they hold ``Envision User`` or ``Envision Administrator`` (Frappe's built-in
``Administrator`` always passes). Portal users (``Website User``), ``Guest``,
disabled users and the disabled GitHub sync bot never pass.

Layer 2 (per-project). An Envision-enabled Project is open only to:

- Envision Administrators and ``Administrator``, who see and manage every
  Envision project. Their access is implicit: they are never stored or listed
  as members.
- Its members (``Envision Project Member`` rows, added and removed by
  admins), who may read, write and create inside it but not delete the
  Project, its Tasks, Milestones, Modules or Links.

An Envision user with no memberships sees no Envision projects. The rules are
enforced by the Project and Task permission hooks (``setu.project_access``),
so Envision's APIs, Desk and the REST API all follow them. ``Envision User``
and ``Envision Administrator`` carry the Project and Task role permissions
themselves (``setu.setup.permissions``), and grant nothing on projects that
are not Envision's.

This module is the single source of truth for both layers' rules.
"""

from collections.abc import Callable, Collection, Iterable
from functools import wraps
from typing import Literal, ParamSpec, TypeVar

import frappe
from frappe import _
from frappe.utils.caching import request_cache
from frappe.utils.typing_validations import transform_parameter_types

from setu.github.bot import BOT_USER

ENVISION_USER = "Envision User"
ENVISION_ADMIN = "Envision Administrator"
ENVISION_ROLES = (ENVISION_USER, ENVISION_ADMIN)

# Layer 2: one row per (project, user) membership.
PROJECT_MEMBER = "Envision Project Member"
# Realtime event a user's tabs get when they join or leave a project.
MEMBERSHIP_EVENT = "envision_projects"
# frappe.local attribute: user -> frozenset of the projects they are a member of,
# for the current request or job only.
MEMBER_PROJECTS_LOCAL = "envision_member_projects"

P = ParamSpec("P")
R = TypeVar("R")


class EnvisionAccessError(frappe.PermissionError):
	"""Caller is not allowed to use Envision.

	The frontend recognises ``exc_type == "EnvisionAccessError"`` to refresh its
	access state and route revoked sessions to ``/no-access``.
	"""


class EnvisionAdminRequiredError(EnvisionAccessError):
	"""Caller is an Envision member who lacks ``Envision Administrator``."""


def has_envision_access(user: str | None = None) -> bool:
	"""True when ``user`` is Administrator or an enabled System User with an Envision role."""
	user = user or frappe.session.user
	if not user or user == "Guest" or user == BOT_USER:
		return False
	if user == "Administrator":
		return True

	info = frappe.get_cached_value("User", user, ("enabled", "user_type"))
	if not info:
		return False
	enabled, user_type = info
	if not enabled or user_type != "System User":
		return False

	roles = frappe.get_roles(user)
	return ENVISION_USER in roles or ENVISION_ADMIN in roles


def is_envision_admin(user: str | None = None) -> bool:
	"""True when ``user`` is Administrator or an enabled System User holding Envision Administrator."""
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	if not has_envision_access(user):
		return False
	return ENVISION_ADMIN in frappe.get_roles(user)


def envision_role_label(user: str | None = None) -> str | None:
	"""Human label shown in the SPA user menu (``Administrator`` / ``Member`` / ``None``)."""
	user = user or frappe.session.user
	if is_envision_admin(user):
		return "Administrator"
	if has_envision_access(user):
		return "Member"
	return None


def require_envision_access(user: str | None = None) -> None:
	if not has_envision_access(user):
		frappe.throw(
			_("You don't have access to Envision. Ask an administrator to assign you an Envision role."),
			EnvisionAccessError,
			title=_("No access to Envision"),
		)


def require_envision_admin(user: str | None = None) -> None:
	if not is_envision_admin(user):
		frappe.throw(
			_("Only an Envision Administrator can do this."),
			EnvisionAdminRequiredError,
			title=_("Envision Administrator required"),
		)


def envision_endpoint(
	level: Literal["user", "admin", "authenticated", "public"],
) -> Callable[[Callable[P, R]], Callable[P, R]]:
	"""Gate a ``setu.api.*`` endpoint. Place *inside* ``@frappe.whitelist(...)``.

	Sets ``fn.envision_access = level`` so every whitelisted endpoint can be
	audited for coverage. Uses ``functools.wraps`` so Frappe's type-annotation
	validator still inspects the wrapped function's signature.
	"""
	if level not in ("user", "admin", "authenticated", "public"):
		raise ValueError(f"Unknown envision_endpoint level: {level!r}")

	def decorator(fn: Callable[P, R]) -> Callable[P, R]:
		if level in ("public", "authenticated"):
			fn.envision_access = level  # type: ignore[attr-defined]
			return fn

		@wraps(fn)
		def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
			if level == "admin":
				require_envision_admin()
			else:
				require_envision_access()
			if args and (getattr(frappe.local, "request", None) or frappe.in_test):
				args, kwargs = transform_parameter_types(fn, args, kwargs)
			return fn(*args, **kwargs)

		wrapper.envision_access = level  # type: ignore[attr-defined]
		return wrapper

	return decorator


def member_users(include_admin_account: bool = True) -> list[str]:
	"""Enabled System Users who hold an Envision role (plus Administrator when requested).

	Every Envision user, whatever their projects: for site-wide checks. Pickers
	and validation inside a project use ``project_users`` instead.
	"""
	members = set(_envision_users())
	if include_admin_account:
		if frappe.db.get_value("User", "Administrator", "enabled"):
			members.add("Administrator")
	else:
		members.discard("Administrator")
	return sorted(members)


def _envision_users(projects: Collection[str] | None = None) -> list[str]:
	"""Enabled System Users holding an Envision role, in one query.

	With ``projects`` (even empty), only Envision Administrators and the
	members of those projects; without, everyone with an Envision role.
	"""
	User = frappe.qb.DocType("User")
	HasRole = frappe.qb.DocType("Has Role")

	query = (
		frappe.qb.from_(User)
		.inner_join(HasRole)
		.on((HasRole.parent == User.name) & (HasRole.parenttype == "User"))
		.select(User.name)
		.distinct()
		.where(
			(User.enabled == 1)
			& (User.user_type == "System User")
			& (User.name.notin(["Guest", BOT_USER]))
			& (HasRole.role.isin(list(ENVISION_ROLES)))
		)
	)
	if projects is not None:
		Member = frappe.qb.DocType(PROJECT_MEMBER)
		is_admin = HasRole.role == ENVISION_ADMIN
		if projects:
			query = query.left_join(Member).on(
				(Member.user == User.name) & (Member.project.isin(list(projects)))
			)
			query = query.where(is_admin | Member.name.isnotnull())
		else:
			query = query.where(is_admin)
	return query.run(pluck=True)


def _with_admin_account(users: Iterable[str]) -> list[str]:
	"""``users`` plus Administrator when that account is enabled, sorted."""
	result = set(users)
	if frappe.db.get_value("User", "Administrator", "enabled"):
		result.add("Administrator")
	return sorted(result)


def member_projects(user: str | None = None) -> frozenset[str]:
	"""Projects ``user`` is a member of (Layer 2).

	Read once per request (one indexed query) and kept only for that request.
	Deliberately not in Redis: a request still reading the database as it was
	before a removal committed could write the old list back after the clear,
	and that stale entry would keep a removed member in until their next change.
	"""
	user = user or frappe.session.user
	memo = _member_projects_memo()
	if user not in memo:
		memo[user] = frozenset(frappe.get_all(PROJECT_MEMBER, filters={"user": user}, pluck="project"))
	return memo[user]


def _member_projects_memo() -> dict[str, frozenset[str]]:
	memo = getattr(frappe.local, MEMBER_PROJECTS_LOCAL, None)
	if memo is None:
		memo = {}
		setattr(frappe.local, MEMBER_PROJECTS_LOCAL, memo)
	return memo


def clear_member_projects_cache(user: str | None = None) -> None:
	"""Forget this request's copy of one user's member projects, or everyone's."""
	memo = getattr(frappe.local, MEMBER_PROJECTS_LOCAL, None)
	if not memo:
		return
	if user:
		memo.pop(user, None)
	else:
		memo.clear()


def is_listed_member(user: str) -> bool:
	"""Whether a stored membership still shows in a project's Members list:
	the user can use Envision and is not an Envision Administrator (who opens
	every project anyway). Rows of disabled, role-less or promoted users stay
	stored, so access comes back as it was if that change is undone."""
	return has_envision_access(user) and not is_envision_admin(user)


def envision_admin_users() -> list[str]:
	"""Enabled System Users holding Envision Administrator, without the
	built-in Administrator account."""
	User = frappe.qb.DocType("User")
	HasRole = frappe.qb.DocType("Has Role")
	return (
		frappe.qb.from_(User)
		.inner_join(HasRole)
		.on((HasRole.parent == User.name) & (HasRole.parenttype == "User"))
		.select(User.name)
		.distinct()
		.where(
			(User.enabled == 1)
			& (User.user_type == "System User")
			& (User.name.notin(["Administrator", "Guest", BOT_USER]))
			& (HasRole.role == ENVISION_ADMIN)
		)
		.run(pluck=True)
	)


def is_envision_enabled(project: str | None) -> bool:
	"""Whether ``project`` is an Envision-enabled Project (cached document read)."""
	if not project:
		return False
	return bool(frappe.get_cached_value("Project", project, "envision_enabled"))


def can_access_project(project: str | None, user: str | None = None) -> bool:
	"""Whether ``user`` may work in ``project`` under Envision's Layer 2 rules.

	Envision Administrators and Administrator may open every project; anyone
	else must have Envision access and be a member. Callers decide whether the
	project is an Envision one.
	"""
	user = user or frappe.session.user
	if not project:
		return False
	if user == "Administrator" or is_envision_admin(user):
		return True
	return has_envision_access(user) and project in member_projects(user)


def project_users(project: str) -> list[str]:
	"""Who may be assigned or mentioned in ``project``: its members who still
	have Envision access, every Envision Administrator, and Administrator
	when enabled."""
	return _with_admin_account(_envision_users([project]))


def colleague_users(user: str | None = None) -> list[str]:
	"""Who a picker with no project (My tasks) offers ``user``.

	Admins see every Envision user. Others see the people they share at least
	one project with, plus every Envision Administrator and Administrator, so
	the picker never reveals who works on projects they cannot open.
	"""
	user = user or frappe.session.user
	if is_envision_admin(user):
		return member_users(include_admin_account=True)
	return _with_admin_account(_envision_users(member_projects(user)))


def validate_member_users(users: Iterable[str], label: str = "Assignee", project: str | None = None) -> None:
	"""Ensure every user in ``users`` may be picked (D8).

	With an Envision ``project``, they must be able to open it
	(``project_users``); otherwise they must be enabled Envision users. The message never names the
	project, which the caller may not be able to read.
	"""
	unique = [u for u in dict.fromkeys(users) if u]
	if not unique:
		return
	if is_envision_enabled(project):
		allowed_users = project_users(project)
		message = _("{0} must be a member of this project: {1}")
	else:
		allowed_users = member_users(include_admin_account=True)
		message = _("{0} must be an enabled Envision member: {1}")
	# Case-insensitive, like the database's collation and ``clean_assignees``.
	allowed = {member.casefold() for member in allowed_users}
	invalid = [u for u in unique if u.casefold() not in allowed]
	if invalid:
		frappe.throw(message.format(label, ", ".join(invalid)), frappe.ValidationError)


def has_envision_role(user: str | None = None) -> bool:
	"""Whether ``user`` holds an Envision role at all (enabled or not)."""
	roles = frappe.get_roles(user or frappe.session.user)
	return ENVISION_USER in roles or ENVISION_ADMIN in roles


@request_cache
def has_non_envision_role_permission(doctype: str, ptype: str, user: str) -> bool:
	"""Whether one of ``user``'s roles other than the Envision roles grants
	``ptype`` at permlevel 0 on ``doctype``.

	The Envision roles grant Project and Task permissions for Envision projects
	only; this tells whether the user may still use non-Envision ones through
	their ERPNext roles. ``read`` also satisfies ``select``, as in Frappe. A
	rule with ``if_owner`` counts as a grant: Frappe applies the owner filter
	itself afterwards.
	"""
	roles = set(frappe.get_roles(user)) - set(ENVISION_ROLES)
	accepted = ("select", "read") if ptype == "select" else (ptype,)
	return any(
		perm.role in roles and not perm.permlevel and any(perm.get(right) for right in accepted)
		for perm in frappe.get_meta(doctype).permissions
	)
