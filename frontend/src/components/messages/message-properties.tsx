import * as React from "react"
import { format } from "date-fns"
import { PickerSelectTrigger } from "@/components/app-ui/field-controls"
import { Property } from "@/components/detail-properties"
import { RailGroup, SaveIndicator } from "@/components/record-detail"
import { RelativeTime } from "@/components/relative-time"
import { TagsCombobox } from "@/components/tasks/tags-combobox"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem } from "@/components/ui/select"
import { useScope } from "@/lib/commands"
import { categories, type Category, type MessageDetail } from "@/lib/messages"
import type { useMessageProperties } from "./use-message-properties"

/**
 * The rail's properties. Category and Tags are pickers that save at once, as
 * on a Task; the rest never changes, so it is text.
 */
export function MessageProperties({
  message: m,
  properties,
  editable,
}: {
  message: MessageDetail
  properties: ReturnType<typeof useMessageProperties>
  editable: boolean
}) {
  const { form, listeners, fieldErrors } = properties
  return (
    <RailGroup label="Properties">
      <dl className="flex flex-col">
        <Property label="Project" plain>
          <span className="min-w-0 wrap-anywhere">{m.project_name}</span>
        </Property>
        {editable ? (
          <>
            <Property
              label="Category"
              htmlFor="message-category"
              error={fieldErrors.category}
            >
              <form.Field name="category" listeners={listeners.picked}>
                {(field) => (
                  <CategorySelect
                    id="message-category"
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                )}
              </form.Field>
            </Property>
            <Property
              label="Tags"
              htmlFor="message-properties-tags"
              error={fieldErrors.tags}
            >
              <form.Field name="tags" listeners={listeners.picked}>
                {(field) => (
                  <TagsCombobox
                    id="message-properties-tags"
                    variant="inline"
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                )}
              </form.Field>
            </Property>
          </>
        ) : (
          <>
            <Property label="Category" plain>
              {m.category || "None"}
            </Property>
            <Property label="Tags" plain>
              {m.tags.length ? (
                <span className="flex min-w-0 flex-wrap gap-1 py-1.5">
                  {m.tags.map((tag) => (
                    <Badge key={tag} variant="secondary" className="max-w-full">
                      <span className="truncate">{tag}</span>
                    </Badge>
                  ))}
                </span>
              ) : (
                "None"
              )}
            </Property>
          </>
        )}
        <Property label="Author" plain>
          <span className="min-w-0 wrap-anywhere">
            {m.author.full_name || m.author.name}
          </span>
        </Property>
        <Property label="Posted" plain>
          {format(new Date(m.creation), "PPp")}
        </Property>
        {m.edited_at && (
          <Property label="Edited" plain>
            {format(new Date(m.edited_at), "PPp")}
          </Property>
        )}
        <Property label="Last activity" plain>
          <RelativeTime value={m.last_activity_at} />
        </Property>
      </dl>
      {editable && (
        <SaveIndicator
          status={properties.status}
          error={properties.error}
          savedAt={properties.savedAt}
          onRetry={() => void properties.flush()}
          onResolve={(choice) => properties.resolveConflicts(choice)}
        />
      )}
    </RailGroup>
  )
}

function CategorySelect({
  id,
  value,
  onChange,
  onBlur,
}: {
  id: string
  value: Category
  onChange: (value: Category) => void
  onBlur: () => void
}) {
  const [open, setOpen] = React.useState(false)
  // Letters typed in the list pick a category; "U" must not mark it unread.
  useScope("confirm", open)
  return (
    <Select
      value={value}
      onValueChange={(next: Category | null) => {
        // A closed select also takes letters, and it has focus after a pick:
        // "U" would then save Update.
        if (open) onChange(next ?? "")
      }}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) onBlur()
      }}
    >
      <PickerSelectTrigger appearance="inline" id={id}>
        {value || <span className="text-muted-foreground">None</span>}
      </PickerSelectTrigger>
      <SelectContent>
        {(["", ...categories] as const).map((category) => (
          <SelectItem
            key={category}
            value={category}
            className="max-md:min-h-11"
          >
            {category || "None"}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
