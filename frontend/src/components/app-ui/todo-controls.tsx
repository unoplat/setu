import * as React from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import { PopoverContent } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

/**
 * Shared design-system controls for My todos, restyling vendored shadcn
 * primitives in one place so every todo surface (list, panel, drawers, phone
 * page) stays visually consistent.
 */

/**
 * Round completion tick built on `ui/checkbox`.
 *
 * Uses an expanded `::after` hit area so phone taps always get at least a
 * 44px touch target while the visual circle stays compact in a fixed-width
 * row lane.
 */
function TodoTick({
  checked,
  onCheckedChange,
  title,
  size = "sm",
  className,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** Used for the accessible name ("Mark … done/not done"). */
  title: string
  size?: "sm" | "lg"
  className?: string
}) {
  return (
    <Checkbox
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(Boolean(next))}
      aria-label={checked ? `Mark “${title}” not done` : `Mark “${title}” done`}
      className={cn(
        "rounded-full border-muted-foreground/40 bg-background hover:border-primary dark:bg-background data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:data-checked:bg-primary",
        size === "sm"
          ? "size-5 after:-inset-3 md:after:-inset-1.5 [&_[data-slot=checkbox-indicator]>svg]:size-3 [&_[data-slot=checkbox-indicator]>svg]:stroke-2"
          : "size-6 after:-inset-2.5 md:after:-inset-1.5 [&_[data-slot=checkbox-indicator]>svg]:size-3.5 [&_[data-slot=checkbox-indicator]>svg]:stroke-2",
        className
      )}
    />
  )
}

/**
 * Start / End slot tile inside the Todo date range picker, built on
 * `Button variant="outline"`.
 */
function TodoDateSlotButton({
  label,
  value,
  hasValue,
  active,
  onClick,
  className,
}: {
  label: string
  value: string
  hasValue: boolean
  active: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-auto w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-start font-normal",
        active
          ? "border-primary ring-2 ring-primary/15 hover:bg-background dark:hover:bg-transparent"
          : "border-border hover:border-foreground/20",
        className
      )}
    >
      <span className="text-meta text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-compact font-medium",
          hasValue ? "text-foreground" : "text-muted-foreground"
        )}
      >
        {value}
      </span>
    </Button>
  )
}

/**
 * Date chip in quick-add and the mobile New todo drawer, built on
 * `Button variant="secondary"`.
 */
function TodoDateChipButton({
  active = false,
  size = "xs",
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size"> & {
  active?: boolean
  size?: "xs" | "sm"
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      size={size}
      className={cn(
        active
          ? "border-sidebar-primary/30 bg-sidebar-primary/10 text-sidebar-primary hover:bg-sidebar-primary/15"
          : "text-muted-foreground hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

/**
 * Range calendar for the todo date picker. On phones (inside Drawer) it fills
 * the width with larger 44px touch cells.
 */
function TodoRangeCalendar({
  mobile = false,
  className,
  ...props
}: React.ComponentProps<typeof Calendar> & { mobile?: boolean }) {
  return (
    <Calendar
      className={cn(
        mobile &&
          "bg-transparent p-0 max-md:mx-auto max-md:calendar-touch max-md:max-w-77",
        className
      )}
      {...props}
    />
  )
}

/** Round primary FAB on phones (above the bottom tab bar). */
function TodoFabButton({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button
      type="button"
      variant="default"
      size="icon-lg"
      className={cn(
        "size-14 rounded-full shadow-lg [&_svg:not([class*='size-'])]:size-6",
        className
      )}
      {...props}
    />
  )
}

/** Single full-width Dates row on the phone todo detail page. */
function TodoDatesRowButton({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button
      type="button"
      variant="outline"
      size="touch"
      className={cn(
        "w-full justify-between rounded-2xl px-4 font-normal",
        className
      )}
      {...props}
    />
  )
}

/** Desktop "List" selector pill in TodoDetailPanel, highlighted while open. */
function TodoListTriggerButton({
  active = false,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size"> & {
  active?: boolean
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        "w-fit max-w-full",
        active && "border-primary ring-2 ring-primary/15",
        className
      )}
      {...props}
    />
  )
}

/** Flush popover surface hosting the searchable todo list command menu. */
function TodoListPopoverContent({
  className,
  ...props
}: React.ComponentProps<typeof PopoverContent>) {
  return (
    <PopoverContent className={cn("w-64 gap-0 p-0", className)} {...props} />
  )
}

export {
  TodoDateChipButton,
  TodoDateSlotButton,
  TodoDatesRowButton,
  TodoFabButton,
  TodoListPopoverContent,
  TodoListTriggerButton,
  TodoRangeCalendar,
  TodoTick,
}
