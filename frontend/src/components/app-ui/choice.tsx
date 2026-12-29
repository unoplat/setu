import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"

/** A list page's one-of-many filter: value to title, in the order given. */
export function Choice({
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
