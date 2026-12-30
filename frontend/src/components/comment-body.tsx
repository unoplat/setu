import * as React from "react"

import type { EditorFlavour } from "@/components/create-project/description-extensions"
import { cn } from "@/lib/utils"

const DescriptionView = React.lazy(
  () => import("@/components/create-project/description-view")
)

/**
 * A posted comment's (or a quote's) HTML. On Tasks and pull requests it is
 * drawn by a read-only editor in the GitHub flavour, as DescriptionView draws
 * a description, so Mermaid diagrams, formulas, alerts and check lists show as
 * they were written; elsewhere it is the HTML as Frappe kept it.
 */
export function CommentBody({
  content,
  flavour,
  className,
}: {
  content: string
  flavour: EditorFlavour
  className?: string
}) {
  // Frappe sanitises every Comment's HTML when it is saved (Comment.validate
  // → sanitize_html), as Desk relies on too; a quote is sanitised again when
  // it is copied. A pull request's is sanitised as it is read from GitHub
  // (setu.github.convert.markdown_to_html).
  const html = (
    <div
      className={cn("envision-comment", className)}
      dangerouslySetInnerHTML={{ __html: content }}
    />
  )
  if (flavour !== "github") return html
  return (
    <React.Suspense fallback={html}>
      <DescriptionView
        value={content}
        flavour="github"
        label="Comment"
        layout="comment-body"
        className={className}
      />
    </React.Suspense>
  )
}
