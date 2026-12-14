import { KanbanSquareIcon, ListIcon } from "lucide-react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  useMyTasksGroupBy,
  useMyTasksLayout,
  useMyTasksLayoutActions,
  type MyTasksGroupBy,
} from "@/lib/my-tasks-layout-store"
import { cn } from "@/lib/utils"

const GROUP_BY_ITEMS: readonly { value: MyTasksGroupBy; label: string }[] = [
  { value: "project", label: "Group: Project" },
  { value: "due", label: "Group: Due date" },
]

/**
 * My tasks' Board / List switch, and how the list groups its Tasks: by
 * Project (the default) or by due date. The Board always has a row per
 * Project. Remembered on this device (lib/my-tasks-layout-store.ts).
 */
export function MyTasksLayoutControls({ className }: { className?: string }) {
  const layout = useMyTasksLayout()
  const groupBy = useMyTasksGroupBy()
  const { layoutChosen, groupByChosen } = useMyTasksLayoutActions()
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <ToggleGroup
        aria-label="Layout"
        variant="outline"
        size="sm"
        spacing={0}
        value={[layout]}
        onValueChange={(value) => {
          const next = value[0]
          if (next === "board" || next === "list") layoutChosen(next)
        }}
      >
        <ToggleGroupItem value="board" aria-label="Board">
          <KanbanSquareIcon />
          <span className="max-md:sr-only">Board</span>
        </ToggleGroupItem>
        <ToggleGroupItem value="list" aria-label="List">
          <ListIcon />
          <span className="max-md:sr-only">List</span>
        </ToggleGroupItem>
      </ToggleGroup>
      {layout === "list" ? (
        <Select
          items={GROUP_BY_ITEMS}
          value={groupBy}
          onValueChange={(next) => {
            if (next === "project" || next === "due") groupByChosen(next)
          }}
        >
          <SelectTrigger size="sm" aria-label="Group by">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end" alignItemWithTrigger={false}>
            {GROUP_BY_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  )
}
