"""Layer 1 (app-level) access control for Envision.

Envision is opt-in for internal ERPNext users (``System User``): a signed-in user
can open Envision and call its APIs only if they hold ``Envision User`` or
``Envision Administrator`` (Frappe's built-in ``Administrator`` always passes).
Portal users (``Website User``), ``Guest``, disabled users and the disabled
GitHub sync bot never pass.

This module is the single source of truth for Envision access checks so Layer 2
(per-project membership) can build cleanly beside ``has_envision_access``.
"""

from collections.abc import Callable, Iterable
from functools import wraps
from typing import Literal, ParamSpec, TypeVar

import frappe
from frappe import _
from frappe.utils.typing_validations import transform_parameter_types

from setu.github.bot import BOT_USER

ENVISION_USER = "Envision User"
ENVISION_ADMIN = "Envision Administrator"
ENVISION_ROLES = (ENVISION_USER, ENVISION_ADMIN)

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

	Used by the assignee and ``@mention`` pickers and assignee validation (D8).
	Layer 2 narrows this further per Project.
	"""
	User = frappe.qb.DocType("User")
	HasRole = frappe.qb.DocType("Has Role")

	rows = (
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
		.run(pluck=True)
	)
	members = set(rows)
	if include_admin_account:
		if frappe.db.get_value("User", "Administrator", "enabled"):
			members.add("Administrator")
	else:
		members.discard("Administrator")
	return sorted(members)


def validate_member_users(users: Iterable[str], label: str = "Assignee") -> None:
	"""Ensure every user in ``users`` is an enabled Envision member (D8)."""
	unique = [u for u in dict.fromkeys(users) if u]
	if not unique:
		return
	# Case-insensitive, like the database's collation and ``clean_assignees``.
	allowed = {member.casefold() for member in member_users(include_admin_account=True)}
	invalid = [u for u in unique if u.casefold() not in allowed]
	if invalid:
		frappe.throw(
			_("{0} must be an enabled Envision member: {1}").format(label, ", ".join(invalid)),
			frappe.ValidationError,
		)
