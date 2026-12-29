"""Why Envision Push Settings.

The site's VAPID key pair (RFC 8292). Browsers subscribe with the public key,
and push services accept only messages signed with the private one, so losing
or changing the pair ends every subscription. It is therefore made once, and
replaced only when an Envision Administrator resets push.

No role has permissions here: setu.push.keys reads and writes it.
"""

from frappe.model.document import Document

PUSH_SETTINGS = "Envision Push Settings"


class EnvisionPushSettings(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		private_key: DF.Password | None
		public_key: DF.Data | None
		site_binding: DF.Data | None
	# end: auto-generated types
