import { PickerSelectTrigger } from "@/components/app-ui/field-controls"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select"
import {
  TASK_TYPE_CLASS,
  TASK_TYPE_ICON,
  TASK_TYPES,
  taskTypeOf,
  type TaskType,
} from "@/lib/tasks"
import { cn } from "@/lib/utils"

// A Task's type (Story, Task or Bug), on ERPNext's own Task.type, drawn with
// its icon and colour (lib/tasks, TASK_TYPE_ICON). Never shown on a milestone.

/** The type's icon in its colour; labelled for screen readers unless `decorative`. */
export function TaskTypeIcon({
  type,
  className,
  decorative = false,
}: {
  /** Anything the server sent: blank or unknown reads as Task. */
  type: string | null | undefined
  className?: string
  /** Next to the type's name, the icon says nothing more. */
  decorative?: boolean
}) {
  const value = taskTypeOf(type)
  const Icon = TASK_TYPE_ICON[value]
  return (
    <Icon
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : value}
      role={decorative ? undefined : "img"}
      className={cn("size-3.5 shrink-0", TASK_TYPE_CLASS[value], className)}
    />
  )
}

/**
 * The type picker. "field": Create Task's outlined field (Paper 03).
 * "inline": a property's quiet value on the Task page (09). "icon": only the
 * icon, for the Subtasks' inline row, where the title needs the width.
 */
export function TaskTypeSelect({
  id,
  value,
  onChange,
  onBlur,
  variant = "field",
}: {
  id: string
  value: TaskType
  onChange: (value: TaskType) => void
  onBlur?: () => void
  variant?: "field" | "inline" | "icon"
}) {
  const iconOnly = variant === "icon"
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next)
      }}
      onOpenChange={(open) => {
        if (!open) onBlur?.()
      }}
    >
      <PickerSelectTrigger
        appearance={variant === "field" ? "field" : "inline"}
        id={id}
        aria-label={iconOnly ? `Type: ${value}` : undefined}
        className={iconOnly ? "[&>svg:last-child]:hidden" : undefined}
      >
        <SelectValue>
          {(current: TaskType) => (
            <>
              <TaskTypeIcon type={current} decorative />
              {iconOnly ? null : current}
            </>
          )}
        </SelectValue>
      </PickerSelectTrigger>
      <SelectContent>
        {TASK_TYPES.map((type) => (
          <SelectItem key={type} value={type}>
            <TaskTypeIcon type={type} decorative />
            {type}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
