"""Why Envision Push Device.

Frappe's own push goes through a Firebase relay and keeps no subscriptions. A
standard Web Push subscription belongs to one browser profile, so there is one
row per endpoint, whoever is signed in there: registering it again as another
user moves the row, and the previous user's notifications stop reaching it.

The endpoint and keys let the holder send to that browser, so no role has
permissions here. The only way in is setu.push.devices, through setu.api.push.
"""

from frappe.model.document import Document

PUSH_DEVICE = "Envision Push Device"


class EnvisionPushDevice(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		auth: DF.Data
		endpoint: DF.LongText
		endpoint_hash: DF.Data
		label: DF.Data | None
		last_seen: DF.Datetime | None
		p256dh: DF.Data
		user: DF.Link
	# end: auto-generated types
