import * as React from "react"
import { Badge } from "@/components/ui/badge"
import {
  MessageSquareTextIcon,
  FlagIcon,
  LayoutGridIcon,
  SquareCheckIcon,
} from "lucide-react"

import { linkIconElement } from "@/lib/links"
import type { ExcerptPart, RecordType, SearchResult } from "@/lib/search"
import { TASK_TYPE_CLASS, TASK_TYPE_ICON, taskTypeOf } from "@/lib/tasks"

export function MessageLabels({ result }: { result: SearchResult }) {
  return (
    <>
      {result.category && <Badge variant="secondary">{result.category}</Badge>}
      {result.is_archived && <Badge variant="outline">Archived</Badge>}
    </>
  )
}

// What the ⌘K dialog and phone Search draw alike.

const RECORD_ICONS: Record<Exclude<RecordType, "link">, React.ReactNode> = {
  task: <SquareCheckIcon />,
  message: <MessageSquareTextIcon />,
  module: <LayoutGridIcon />,
  milestone: <FlagIcon />,
}

/**
 * A result's kind as an icon; a link wears its type's, and a Task its Task
 * type's (Story, Task or Bug), sized by the row like the others.
 */
export function RecordIcon({ result }: { result: SearchResult }) {
  if (result.type === "task") {
    const type = taskTypeOf(result.task_type)
    const Icon = TASK_TYPE_ICON[type]
    return (
      <Icon aria-label={type} role="img" className={TASK_TYPE_CLASS[type]} />
    )
  }
  return (
    <>
      {result.type === "link"
        ? linkIconElement(result.icon)
        : RECORD_ICONS[result.type]}
    </>
  )
}

/** Text with its matched parts marked: a description excerpt, or a title. */
export function MatchedText({
  parts,
  className,
  markClassName,
}: {
  parts: ExcerptPart[]
  className?: string
  markClassName?: string
}) {
  if (!parts.length) return null
  return (
    <span className={className}>
      {parts.map((part, index) =>
        part.match ? (
          // Parts are positional: the same text can match twice.
          <mark key={index} className={markClassName}>
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{part.text}</React.Fragment>
        )
      )}
    </span>
  )
}
