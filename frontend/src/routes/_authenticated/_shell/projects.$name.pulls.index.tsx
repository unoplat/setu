import { createFileRoute } from "@tanstack/react-router"

import { PullListScreen } from "@/components/pulls/pull-list"
import { pullListSearch } from "@/lib/pulls"

export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/pulls/"
)({
  validateSearch: pullListSearch,
  component: PullListPage,
})

function PullListPage() {
  const { name } = Route.useParams()
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PullListScreen
      key={name}
      project={name}
      filters={filters}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  )
}
