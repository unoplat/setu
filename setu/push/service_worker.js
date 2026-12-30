/*
 * Envision's service worker, served by setu.api.push.service_worker with the
 * scope /envision. It shows Web Push notifications and opens what they are
 * about, and nothing else: there is no fetch handler and no cache, so the app
 * stays online-only and a new version is never held back here.
 *
 * Plain JavaScript with no build step: the browser runs this file as it is.
 * The payload it gets is written by setu/push/deliver.py; the page's side of
 * the navigation message is frontend/src/lib/push.ts.
 */

const APP_PATH = "/envision";
const FALLBACK = {
	title: "Envision",
	body: "You have a new notification",
	url: "/envision/inbox",
};
const ICON = "/assets/setu/images/envision-192.png";

/** How long an open page has to say it will show the URL itself. */
const ACK_TIMEOUT_MS = 1500;

// Nothing is cached, so a new version has nothing to wait for.
self.addEventListener("install", (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
	event.waitUntil(show(readPayload(event)));
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(openApp(safePath(event.notification.data?.url)));
});

/**
 * Always shows something, whatever arrived: Safari takes the subscription
 * away after pushes that showed nothing, and Chrome shows a notice of its own.
 */
async function show({ title, body, url, tag, unread }) {
	const options = {
		body,
		icon: ICON,
		// `shownAt` lets the page tell which ones its unread count covers.
		data: { url, shownAt: Date.now() },
		// The tag is the notification's own name, so it replaces only itself: one
		// back from a snooze, which should alert again. `renotify` needs a tag.
		...(tag ? { tag, renotify: true } : {}),
	};
	await Promise.all([
		self.registration
			.showNotification(title, options)
			.catch(() => self.registration.showNotification(title, { body, data: options.data })),
		setBadge(unread),
	]);
}

function readPayload(event) {
	let payload = null;
	try {
		payload = event.data?.json();
	} catch {
		// Not JSON: the generic notification stands in.
	}
	const title = text(payload?.title);
	if (!title) return { ...FALLBACK, url: safePath(payload?.url), tag: "", unread: null };
	return {
		title,
		body: text(payload.body),
		url: safePath(payload.url),
		tag: text(payload.tag),
		unread: Number.isInteger(payload.unread) && payload.unread >= 0 ? payload.unread : null,
	};
}

function text(value) {
	return typeof value === "string" ? value : "";
}

/** The app icon's unread count, where there is one. Never fails the push. */
async function setBadge(unread) {
	if (unread === null) return;
	try {
		if (unread > 0) await self.navigator.setAppBadge?.(unread);
		else await self.navigator.clearAppBadge?.();
	} catch {
		// Unsupported or not allowed; the notification matters more.
	}
}

function isAppPath(pathname) {
	// The scope is only a string prefix, so it covers /envision-anything too.
	return pathname === APP_PATH || pathname.startsWith(`${APP_PATH}/`);
}

/** `value` as a path inside Envision; the Inbox for anything else. */
function safePath(value) {
	if (typeof value !== "string") return FALLBACK.url;
	try {
		const url = new URL(value, self.location.origin);
		if (url.origin === self.location.origin && isAppPath(url.pathname)) {
			return url.pathname + url.search + url.hash;
		}
	} catch {
		// Not a URL.
	}
	return FALLBACK.url;
}

/**
 * Shows `path` in the Envision window last used, or a new one. The page is
 * asked to go there by itself, through its router like any link, so
 * a page that asks about unsaved edits still can; it is reloaded only when it
 * does not answer.
 */
async function openApp(path) {
	const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
	const pages = windows.filter((client) => isAppPath(new URL(client.url).pathname));
	const page =
		pages.find((client) => client.focused) ??
		pages.find((client) => client.visibilityState === "visible") ??
		pages[0];
	if (!page) return self.clients.openWindow(path);

	// Asked before it is focused, but not awaited: a suspended page only
	// answers once focusing it has woken it.
	const answered = askToNavigate(page, path);
	await page.focus().catch(() => null);
	if (await answered) return undefined;
	try {
		return await page.navigate(path);
	} catch {
		// Refused for a page this worker does not control (a forced reload).
	}
	return self.clients.openWindow(path).catch(() => null);
}

/** Whether the page said, in time, that it will show `path`. */
function askToNavigate(client, path) {
	return new Promise((resolve) => {
		const { port1, port2 } = new MessageChannel();
		const timer = setTimeout(() => finish(false), ACK_TIMEOUT_MS);
		function finish(answered) {
			clearTimeout(timer);
			port1.close();
			resolve(answered);
		}
		port1.onmessage = () => finish(true);
		client.postMessage(
			// A page that wakes after this must not navigate a second time.
			{ type: "envision:navigate", url: path, expires: Date.now() + ACK_TIMEOUT_MS },
			[port2]
		);
	});
}
