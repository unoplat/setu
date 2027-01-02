import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toastRefusal, useAutosaveForm } from "@/lib/autosave"
import { useFrappePost, useInvalidate } from "@/lib/frappe-query"
import {
  messageApi,
  useRefreshBoard,
  type Category,
  type MessageDetail,
} from "@/lib/messages"
import { queryKeys } from "@/lib/query-keys"

type Properties = { category: Category; tags: string[] }

/** The properties the rail edits, each saved as it is picked (lib/autosave). */
export function useMessageProperties(message: MessageDetail) {
  const { name, project, category, tags } = message
  const client = useQueryClient()
  const invalidate = useInvalidate()
  const refresh = useRefreshBoard()
  const update = useFrappePost<{ message: MessageDetail }>(
    messageApi + "update_message"
  )
  const saved = React.useMemo<Properties>(
    () => ({ category, tags }),
    [category, tags]
  )
  return useAutosaveForm<Properties>({
    saved,
    onRefused: toastRefusal<Properties>({ category: "Category", tags: "Tags" }),
    save: async (changes) => {
      const { message: next } = await update.call({ name, ...changes })
      const queryKey = queryKeys.messages.detail(name)
      // A read sent before this save must not put the old values back.
      await client.cancelQueries({ queryKey })
      client.setQueryData<{ message: MessageDetail }>(
        queryKey,
        (old) =>
          old && {
            message: {
              ...old.message,
              category: next.category,
              tags: next.tags,
              edited_at: next.edited_at,
            },
          }
      )
      refresh(project, name)
      if (changes.tags) void invalidate(queryKeys.tags.list)
      void invalidate(queryKeys.search.all)
      return { category: next.category, tags: next.tags }
    },
  })
}
