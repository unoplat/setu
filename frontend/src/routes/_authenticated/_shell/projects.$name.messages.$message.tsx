import { createFileRoute, Navigate } from "@tanstack/react-router"
import { ProjectHeader } from "@/components/project-header"
import { RecordPlaceholder } from "@/components/record-placeholder"
import { MessageScreen } from "@/components/messages/message-screen"
import { Button } from "@/components/ui/button"
import { boardSearch, useMessage } from "@/lib/messages"
import { frappeErrorMessage, isNotAvailableError } from "@/lib/frappe-error"

export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/messages/$message"
)({
  validateSearch: boardSearch,
  component: MessagePage,
})
function MessagePage() {
  const { name, message } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data, error, isFetchedAfterMount, refetch } = useMessage(message)
  const row = data?.message
  if (row && isFetchedAfterMount && !isNotAvailableError(error)) {
    if (row.project !== name)
      return (
        <Navigate
          to="/projects/$name/messages/$message"
          params={{ name: row.project, message }}
          replace
        />
      )
    return (
      <MessageScreen
        key={message}
        message={row}
        back={() =>
          void navigate({
            to: "/projects/$name/messages",
            params: { name },
            search: true,
          })
        }
      />
    )
  }
  return (
    <>
      <ProjectHeader
        name={name}
        projectName={name}
        section="Message Board"
        page={{ title: message, sectionTo: "/projects/$name/messages" }}
      />
      <RecordPlaceholder loading={!error}>
        {error && !isNotAvailableError(error) ? (
          <>
            {frappeErrorMessage(error)}{" "}
            <Button variant="outline" onClick={() => void refetch()}>
              Try again
            </Button>
          </>
        ) : (
          "This message doesn't exist."
        )}
      </RecordPlaceholder>
    </>
  )
}
