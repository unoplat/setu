import * as React from "react"
import { XIcon } from "lucide-react"
import { AssigneeAvatar } from "@/components/milestones/assignee-avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useDebounce } from "@/hooks/use-debounce"
import { useIsMobile } from "@/hooks/use-mobile"
import { useScope } from "@/lib/commands"
import { useNotifiable, type Person } from "@/lib/messages"
import type { Draft } from "./draft"

type Mode = NonNullable<Draft["mode"]>
export function NotifyPicker({
  project,
  mode,
  users,
  people,
  count,
  onMode,
  onUsers,
}: {
  project: string
  mode: Mode
  users: string[]
  people: Person[]
  count?: number
  onMode: (mode: Mode) => void
  onUsers: (ids: string[]) => void
}) {
  const mobile = useIsMobile()
  const [open, setOpen] = React.useState(false)
  const [q, setQ] = React.useState("")
  const search = useDebounce(q, 200)
  const { data, error, refetch } = useNotifiable(project, search, open)
  useScope("confirm", open)
  const labels = {
    all: `Everyone with access (${count ?? "…"})`,
    selected: "Only people I choose",
    none: "No one",
  }
  const toggle = (id: string) =>
    onUsers(
      users.includes(id) ? users.filter((user) => user !== id) : [...users, id]
    )
  return (
    <div className="flex flex-col gap-2">
      <span className="font-medium">Notify</span>
      <Button
        type="button"
        variant="outline"
        className="h-11 justify-between rounded-lg font-normal"
        onClick={() => setOpen(true)}
      >
        {labels[mode]}
        {mode === "selected" && " (" + users.length + ")"}
        <span className="text-sidebar-primary">Change</span>
      </Button>
      {mode === "all" && count !== undefined && count > 25 && (
        <p role="status">This will notify {count} people.</p>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side={mobile ? "bottom" : "right"}
          showCloseButton={false}
          className="max-h-[95dvh] overflow-y-auto p-5 max-md:rounded-t-3xl data-[side=right]:sm:max-w-[520px] md:max-h-dvh"
        >
          <header className="flex items-center justify-between">
            <SheetTitle>Who to notify</SheetTitle>
            <Button variant="ghost" size="touch" onClick={() => setOpen(false)}>
              Done
            </Button>
          </header>
          <p className="text-muted-foreground">
            Notification settings don’t change who can view this message.
          </p>
          {(["all", "selected", "none"] as const).map((choice) => (
            <React.Fragment key={choice}>
              <label className="flex min-h-11 items-center gap-3 rounded-lg px-2 has-checked:bg-muted">
                <input
                  type="radio"
                  name="notify"
                  checked={mode === choice}
                  onChange={() => onMode(choice)}
                />
                {labels[choice]}
              </label>
              {choice === "all" && mode === "all" && (count ?? 0) > 25 && (
                <p role="status">This will notify {count} people.</p>
              )}
              {choice === "selected" && mode === "selected" && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1">
                    {users.map((id) => (
                      <Button
                        key={id}
                        variant="secondary"
                        className="max-w-full max-md:h-11"
                        onClick={() => toggle(id)}
                      >
                        <span className="truncate">
                          {people.find((p) => p.name === id)?.full_name ||
                            "Project member"}
                        </span>
                        <XIcon />
                        <span className="sr-only">Remove</span>
                      </Button>
                    ))}
                  </div>
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    aria-label="Find people"
                    placeholder="Find people"
                  />
                  {error ? (
                    <Button onClick={() => void refetch()}>Try again</Button>
                  ) : !data ? (
                    "Finding people…"
                  ) : !data.message.users.length ? (
                    "No people found"
                  ) : null}
                  <div className="max-h-[35dvh] overflow-y-auto">
                    {data?.message.users.map((person) => {
                      const label = person.full_name || "Project member"
                      return (
                        <label
                          key={person.name}
                          className="flex min-h-11 items-center gap-3 rounded-lg px-2 hover:bg-muted"
                        >
                          <input
                            type="checkbox"
                            checked={users.includes(person.name)}
                            onChange={() => toggle(person.name)}
                          />
                          <AssigneeAvatar
                            person={{ ...person, full_name: label }}
                          />
                          <span className="truncate">{label}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
            </React.Fragment>
          ))}
        </SheetContent>
      </Sheet>
    </div>
  )
}
