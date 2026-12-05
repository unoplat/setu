import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useFrappeAuth } from "frappe-react-sdk"

import { EnvisionLogo } from "@/components/envision-logo"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

export const Route = createFileRoute("/_authenticated/no-access")({
  component: NoAccessPage,
})

function NoAccessPage() {
  const router = useRouter()
  const { logout } = useFrappeAuth()

  async function handleSignOut() {
    await logout()
    await router.invalidate()
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Empty className="max-w-md">
        <EmptyHeader>
          <EmptyMedia>
            <EnvisionLogo className="size-10" />
          </EmptyMedia>
          <EmptyTitle>You don&apos;t have access to Envision</EmptyTitle>
          <EmptyDescription>
            Ask an administrator to assign you an Envision role in Frappe Desk.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href="/apps" />}
            >
              Go to apps
            </Button>
            <Button variant="ghost" onClick={handleSignOut}>
              Sign out
            </Button>
          </div>
        </EmptyContent>
      </Empty>
    </div>
  )
}
