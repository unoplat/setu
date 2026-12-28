import * as React from "react"
import { format, subDays } from "date-fns"
import { ListFilterIcon, SearchIcon } from "lucide-react"
import { HotkeyText } from "@/components/hotkey-hint"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { useIsMobile } from "@/hooks/use-mobile"
import { useCommand, useScope } from "@/lib/commands"
import { categories, type BoardFilters, type MessageRow } from "@/lib/messages"

type Props = {
  filters: BoardFilters
  onChange: (next: BoardFilters) => void
  options: MessageRow[]
}

function Choice({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string
  items: Record<string, string>
  onChange: (value: string) => void
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (v !== null) onChange(v)
      }}
    >
      <SelectTrigger
        aria-label={label}
        className="max-w-44 border-border bg-transparent max-md:min-h-11"
      >
        <span className="truncate">{items[value] ?? value}</span>
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([id, title]) => (
          <SelectItem key={id} value={id} className="max-w-72 max-md:min-h-11">
            {title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Sort({ filters, onChange }: Omit<Props, "options">) {
  return (
    <Choice
      label="Sort by"
      value={filters.sort ?? "activity"}
      items={{ activity: "Latest activity", newest: "Newest posted" }}
      onChange={(value) =>
        onChange({
          ...filters,
          sort: value === "newest" ? "newest" : undefined,
        })
      }
    />
  )
}

function date(daysAgo: number) {
  return format(subDays(new Date(), daysAgo), "yyyy-MM-dd")
}

function Refinements({ filters: f, onChange, options }: Props) {
  const mobile = useIsMobile()
  const [custom, setCustom] = React.useState(false)
  const tags = Array.from(new Set(options.flatMap((row) => row.tags))).sort()
  const authors = Object.fromEntries(
    options.map((row) => [
      row.author.name,
      row.author.full_name || row.author.name,
    ])
  )
  const period = [7, 30, 90].find(
    (n) => date(n - 1) === f.from && f.to === date(0)
  )
  const range = custom
    ? "custom"
    : period
      ? String(period)
      : f.from || f.to
        ? "custom"
        : ""
  const field = "flex items-center justify-between max-md:border-b max-md:py-2"
  return (
    <>
      {mobile && (
        <div className={field}>
          Sort by
          <Sort filters={f} onChange={onChange} />
        </div>
      )}
      <div className={field}>
        {mobile && "Tag"}
        <Choice
          label="Tag"
          value={f.tag ?? ""}
          items={{
            "": mobile ? "Any tag" : "Tag",
            ...Object.fromEntries(tags.map((t) => [t, t])),
          }}
          onChange={(tag) => onChange({ ...f, tag: tag || undefined })}
        />
      </div>
      <div className={field}>
        {mobile && "Author"}
        <Choice
          label="Author"
          value={f.author ?? ""}
          items={{ "": mobile ? "Anyone" : "Author", ...authors }}
          onChange={(author) => onChange({ ...f, author: author || undefined })}
        />
      </div>
      <div className={field}>
        {mobile && "Posted"}
        <Choice
          label="Posted"
          value={range}
          items={{
            "": "Any time",
            7: "Past 7 days",
            30: "Past 30 days",
            90: "Past 90 days",
            custom: "Custom",
          }}
          onChange={(value) => {
            setCustom(value === "custom")
            if (value !== "custom")
              onChange({
                ...f,
                from: value ? date(Number(value) - 1) : undefined,
                to: value ? date(0) : undefined,
              })
          }}
        />
      </div>
      {range === "custom" && (
        <div className="flex flex-wrap items-center gap-2 max-md:py-2">
          <Input
            type="date"
            aria-label="From date"
            max={f.to}
            value={f.from ?? ""}
            onChange={(e) =>
              onChange({ ...f, from: e.target.value || undefined })
            }
            className="w-auto min-w-0 max-md:h-11"
          />
          <Input
            type="date"
            aria-label="To date"
            min={f.from}
            value={f.to ?? ""}
            onChange={(e) =>
              onChange({ ...f, to: e.target.value || undefined })
            }
            className="w-auto min-w-0 max-md:h-11"
          />
        </div>
      )}
      <label className="flex min-h-9 items-center gap-2 text-sm max-md:min-h-14 max-md:flex-row-reverse max-md:justify-between">
        <Switch
          checked={!!f.archived}
          onCheckedChange={(archived) =>
            onChange({ ...f, archived: archived || undefined })
          }
        />
        Show archived
      </label>
    </>
  )
}

export function BoardControls({ filters, onChange, options }: Props) {
  const mobile = useIsMobile()
  const [pending, setPending] = React.useState<BoardFilters>()
  useScope("confirm", !!pending)
  const input = React.useRef<HTMLInputElement>(null)
  useCommand("messageBoard.search", () => input.current?.focus())
  const q = filters.q ?? ""
  return (
    <div className="flex flex-col gap-3 max-md:flex-col-reverse">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 gap-1.5 overflow-x-auto">
          {(["All", ...categories] as const).map((c) => {
            const active = (filters.category ?? "All") === c
            return (
              <Button
                key={c}
                variant={active ? "secondary" : "outline"}
                className={
                  active
                    ? "bg-foreground text-background hover:bg-foreground/90 max-md:h-11"
                    : "max-md:h-11"
                }
                aria-pressed={active}
                onClick={() =>
                  onChange({
                    ...filters,
                    category: c === "All" ? undefined : c,
                  })
                }
              >
                {c}
              </Button>
            )
          })}
        </div>
        {!mobile && <Sort filters={filters} onChange={onChange} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1">
          <SearchIcon className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            ref={input}
            placeholder="Search messages and replies"
            aria-label="Search messages and replies"
            value={q}
            onChange={(e) =>
              onChange({ ...filters, q: e.target.value || undefined })
            }
            className="ps-9 max-md:h-11 md:pe-8"
          />
          <HotkeyText
            command="messageBoard.search"
            className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground max-md:hidden"
          />
        </div>
        {mobile ? (
          <Button
            size="icon-touch"
            variant="ghost"
            aria-label="Filter and sort"
            onClick={() => setPending(filters)}
          >
            <ListFilterIcon />
          </Button>
        ) : (
          <Refinements
            filters={filters}
            onChange={onChange}
            options={options}
          />
        )}
      </div>
      {pending && (
        <Sheet
          open
          onOpenChange={(open) => {
            if (!open) setPending(undefined)
          }}
        >
          <SheetContent
            side="bottom"
            className="max-h-[90dvh] overflow-auto rounded-t-3xl p-5 pb-safe-bottom"
            showCloseButton={false}
          >
            <div className="flex items-center justify-between">
              <SheetTitle>Filter and sort</SheetTitle>
              <Button
                variant="ghost"
                className="max-md:min-h-11"
                onClick={() => setPending({ q, category: filters.category })}
              >
                Reset
              </Button>
            </div>
            <div className="flex flex-col">
              <Refinements
                filters={pending}
                onChange={setPending}
                options={options}
              />
            </div>
            <Button
              size="touch"
              className="mb-4"
              onClick={() => {
                onChange({ ...pending, q: q || undefined })
                setPending(undefined)
              }}
            >
              Apply filters
            </Button>
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
