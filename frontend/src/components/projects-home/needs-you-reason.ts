import {
  BanIcon,
  BugIcon,
  CalendarIcon,
  ClockIcon,
  EyeIcon,
  type LucideIcon,
} from "lucide-react"

import type { NeedsYouReason } from "@/lib/needs-you"

/** Each reason's label, icon and colour token (index.css, --reason-*). */
export const REASON_STYLE: Record<
  NeedsYouReason,
  { label: string; icon: LucideIcon; text: string; color: string }
> = {
  overdue: {
    label: "Overdue",
    icon: ClockIcon,
    text: "text-reason-overdue",
    color: "var(--reason-overdue)",
  },
  "due-soon": {
    label: "Due soon",
    icon: CalendarIcon,
    text: "text-reason-due-soon",
    color: "var(--reason-due-soon)",
  },
  review: {
    label: "Review",
    icon: EyeIcon,
    text: "text-reason-review",
    color: "var(--reason-review)",
  },
  blocked: {
    label: "Blocked",
    icon: BanIcon,
    text: "text-reason-blocked",
    color: "var(--reason-blocked)",
  },
  bug: {
    label: "Bug",
    icon: BugIcon,
    text: "text-destructive",
    color: "var(--destructive)",
  },
}
