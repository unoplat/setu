import { ShieldIcon } from "lucide-react"

import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useCurrentUser } from "@/lib/auth"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { useEnvisionAdministrators } from "@/lib/members"

/**
 * Settings → Administrators: a read-only list of Envision Administrators.
 * They open every project without being added, so project Members lists leave
 * them out; this is where everyone sees who they are and whom to ask for
 * access. The role itself is given and taken in Frappe Desk.
 */
export function AdministratorSettings() {
  const { currentUser } = useCurrentUser()
  const { data, error, isLoading, refetch } = useEnvisionAdministrators()
  const admins = data?.message

  return (
    <section className="grid gap-6">
      <div className="grid gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Administrators</h2>
        <p className="text-sm text-muted-foreground">
          Envision Administrators can open every project, create projects and
          add or remove members. Ask one of them for access to a project. The
          role is given in Frappe Desk.
        </p>
      </div>

      {isLoading || (!admins && !error) ? (
        <Skeleton className="h-42 w-full" />
      ) : error || !admins ? (
        <div className="flex items-center gap-3 rounded-lg border px-4 py-3.5">
          <p className="grow text-sm text-destructive">
            {error
              ? frappeErrorMessage(error)
              : "Administrators could not be loaded."}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void refetch()}
          >
            Try again
          </Button>
        </div>
      ) : admins.length ? (
        <ul
          className="flex flex-col overflow-hidden rounded-lg border"
          aria-label="Envision Administrators"
        >
          {admins.map((admin) => (
            <li
              key={admin.user}
              className="flex min-h-14 items-center gap-3 border-b px-4 py-2 last:border-b-0"
            >
              <AssigneeAvatar
                person={{
                  name: admin.user,
                  full_name: admin.full_name,
                  user_image: admin.user_image,
                }}
                className="size-8 data-[size=sm]:size-8"
              />
              <div className="flex min-w-0 grow flex-col gap-px">
                <span className="truncate text-sm leading-4.5 font-medium">
                  {admin.full_name}
                  {admin.user === currentUser ? " (you)" : null}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {admin.user}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 rounded-lg border border-dashed px-4 py-5 text-compact leading-5 text-muted-foreground">
          <ShieldIcon className="size-4 shrink-0" aria-hidden />
          No one holds Envision Administrator yet. A System Manager can give the
          role in Frappe Desk.
        </p>
      )}
    </section>
  )
}
