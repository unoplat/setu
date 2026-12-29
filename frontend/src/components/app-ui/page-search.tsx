import * as React from "react"
import { SearchIcon } from "lucide-react"

import { HotkeyHint } from "@/components/hotkey-hint"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useCommand } from "@/lib/commands"

/**
 * The search field of the page the user is on. S or / goes to it wherever a
 * page has one, so a page mounts at most one of these.
 */
export function PageSearch({
  label,
  placeholder = label,
  value,
  onValueChange,
  className,
  inputClassName,
  children,
  ...inputProps
}: {
  label: string
  value: string
  onValueChange: (value: string) => void
  inputClassName?: string
  /** Shown after the field, before the shortcut: a match count. */
  children?: React.ReactNode
} & Omit<
  React.ComponentProps<typeof InputGroupInput>,
  "value" | "onChange" | "type" | "ref" | "children"
>) {
  const input = React.useRef<HTMLInputElement>(null)
  const focus = () => {
    input.current?.focus()
    input.current?.select()
  }
  useCommand("page.search", focus)
  useCommand("page.searchSlash", focus)
  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        {...inputProps}
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className={inputClassName}
      />
      <InputGroupAddon align="inline-end">
        {children}
        <HotkeyHint command="page.search" />
      </InputGroupAddon>
    </InputGroup>
  )
}
