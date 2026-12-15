import { createFileRoute } from "@tanstack/react-router"
import { MessageBoard } from "@/components/messages/message-board"
import { boardSearch } from "@/lib/messages"

export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/messages/"
)({
  validateSearch: boardSearch,
  component: BoardPage,
})
function BoardPage() {
  const { name } = Route.useParams()
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <MessageBoard
      key={name}
      project={name}
      filters={filters}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  )
}
