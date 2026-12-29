import {
  useIsFetching,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import type { FrappeError } from "frappe-react-sdk"
import { RefreshCwIcon } from "lucide-react"

import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { Button } from "@/components/ui/button"
import { frappeErrorMessage } from "@/lib/frappe-error"
import { cn } from "@/lib/utils"

/** A GitHub account's initials. Its picture would be fetched from GitHub. */
export function LoginAvatar({
  login,
  className,
}: {
  login: string
  className?: string
}) {
  return (
    <AssigneeAvatar
      person={{ name: login, full_name: login, user_image: null }}
      className={className}
    />
  )
}

/** A section's title with how many it holds. */
export function CountedHeading({
  children,
  count,
  className,
}: {
  children: React.ReactNode
  count?: React.ReactNode
  className?: string
}) {
  return (
    <h2 className={cn("flex items-center gap-2 font-semibold", className)}>
      {children}
      {count === undefined ? null : (
        <span className="text-xs font-normal text-muted-foreground">
          {count}
        </span>
      )}
    </h2>
  )
}

/** Reads the page's pull requests from GitHub again, ahead of the next poll. */
export function RefreshPulls({
  label,
  queryKey,
}: {
  label: string
  queryKey: QueryKey
}) {
  const queryClient = useQueryClient()
  const fetching = useIsFetching({ queryKey }) > 0
  return (
    <Button
      variant="outline"
      size="icon"
      className="max-md:size-11 max-md:border-0"
      aria-label={label}
      title={label}
      disabled={fetching}
      onClick={() => void queryClient.invalidateQueries({ queryKey })}
    >
      <RefreshCwIcon className={cn(fetching && "animate-spin")} />
    </Button>
  )
}

/** A failed poll: what is on screen stays, and polling stops until a retry. */
export function StaleNotice({
  error,
  onRetry,
  className,
}: {
  error: FrappeError
  onRetry: () => void
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn("flex items-center gap-3 text-compact", className)}
    >
      <span>
        Couldn’t refresh, so this may be out of date.{" "}
        {frappeErrorMessage(error)}
      </span>
      <Button size="sm" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
