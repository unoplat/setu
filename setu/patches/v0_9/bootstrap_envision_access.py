"""Bootstrap Layer 1 Envision roles and initial Envision Administrator grants (D1)."""

from setu.setup.access_bootstrap import bootstrap_envision_access


def execute() -> None:
	bootstrap_envision_access()
