import { createFileRoute, redirect } from "@tanstack/react-router"

import { frappeLoginHref } from "@/lib/auth"

// Pathless layout: every route under `_authenticated/` requires a Frappe
// session and Envision app access. Guests go to Frappe's login page; signed-in
// users whose access was revoked mid-session land on `/no-access`.
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ context, location }) => {
    if (!context.auth.currentUser) {
      // `/login` is a Frappe page, not a router route. Without
      // `reloadDocument` a relative href is treated as in-app navigation and
      // the basepath rewrite turns it into /envision/login (Not Found).
      // `publicHref` keeps the /envision basepath that `href` strips, so
      // Frappe returns to the real URL after sign-in.
      throw redirect({
        href: frappeLoginHref(location.publicHref),
        reloadDocument: true,
      })
    }

    const onNoAccess = location.pathname === "/no-access"
    const hasAccess = Boolean(context.auth.access?.hasAccess)
    if (!hasAccess && !onNoAccess) {
      throw redirect({ to: "/no-access" })
    }
    if (hasAccess && onNoAccess) {
      throw redirect({ to: "/" })
    }
  },
})
