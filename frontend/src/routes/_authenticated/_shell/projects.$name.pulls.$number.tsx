import { createFileRoute, redirect } from "@tanstack/react-router"

import { PullScreen } from "@/components/pulls/pull-screen"
import { pullSearch } from "@/lib/pulls"

export const Route = createFileRoute(
  "/_authenticated/_shell/projects/$name/pulls/$number"
)({
  validateSearch: pullSearch,
  beforeLoad: ({ params: { name, number } }) => {
    if (!/^[1-9]\d*$/.test(number))
      throw redirect({ to: "/projects/$name/pulls", params: { name } })
  },
  component: PullPage,
})

function PullPage() {
  const { name, number } = Route.useParams()
  const { tab = "summary", ...filters } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PullScreen
      key={`${name}/${number}`}
      project={name}
      number={Number(number)}
      tab={tab}
      onTabChange={(next) =>
        void navigate({
          search: { ...filters, tab: next === "summary" ? undefined : next },
        })
      }
      filters={filters}
    />
  )
}
