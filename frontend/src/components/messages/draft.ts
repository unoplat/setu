import { z } from "zod"
import { categories } from "@/lib/messages"

const schema = z.object({
  title: z.string(),
  content: z.string(),
  category: z.enum(["", ...categories]),
  tags: z.array(z.string()),
  mode: z.enum(["all", "selected", "none"]).nullable(),
  users: z.array(z.string()),
})
export type Draft = z.infer<typeof schema>
export function readDraft(key: string) {
  try {
    return schema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"))
      .data
  } catch {
    return undefined
  }
}
export function hasDraft(value: Draft) {
  return Boolean(
    value.title ||
    value.content ||
    value.category ||
    value.tags.length ||
    value.mode ||
    value.users.length
  )
}
export function storeDraft(key: string, value?: Draft) {
  try {
    if (value && hasDraft(value))
      localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
export function notifyMode(value: Draft, count?: number) {
  return (
    value.mode ??
    (value.category === "Announcement" && count !== undefined && count <= 25
      ? "all"
      : "none")
  )
}
