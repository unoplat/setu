import * as React from "react"
import {
  areHotkeysEqual,
  useCustomHotkeys,
  useHotkeyRecorder,
  type Hotkey,
  type HotkeyRecorderValidationContext,
} from "@tanstack/react-hotkeys"
import { RotateCcwIcon } from "lucide-react"

import { BindingKeys } from "@/components/hotkey-hint"
import { Button } from "@/components/ui/button"
import {
  COMMAND_GROUPS,
  COMMANDS,
  SCOPES,
  formatBinding,
  isCommandId,
  listCommands,
  saveHotkeys,
  useBinding,
  type CommandDefinition,
} from "@/lib/commands"
import { cn } from "@/lib/utils"

/** Show the whole catalog, including actions on pages that aren't mounted. */
export function ShortcutSettings() {
  const { customHotkeys, resetCustomHotkeys } = useCustomHotkeys()
  const commands = React.useMemo(() => listCommands(), [])
  const anyCustomized = Object.keys(customHotkeys).length > 0

  // Every row owns a recorder and each one listens on the document, so only
  // one may record at a time: starting a row cancels the previous one.
  const cancelActive = React.useRef<(() => void) | null>(null)
  const claimRecorder = React.useCallback((cancel: () => void) => {
    cancelActive.current?.()
    cancelActive.current = cancel
  }, [])

  return (
    <section className="grid gap-6">
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold tracking-tight">
            Keyboard shortcuts
          </h2>
          <p className="text-sm text-muted-foreground">
            Click a shortcut and press the new keys; press several in a row for
            a sequence. Enter confirms, Escape cancels, Backspace removes the
            last key or clears the shortcut. Shortcuts only fire where their
            command applies.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!anyCustomized}
          onClick={resetCustomHotkeys}
        >
          <RotateCcwIcon />
          Reset all
        </Button>
      </div>

      {COMMAND_GROUPS.map((group) => {
        const rows = commands.filter((command) => command.group === group)
        if (rows.length === 0) return null
        return (
          <div key={group} className="grid gap-2">
            <h3 className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {group}
            </h3>
            <div className="divide-y rounded-2xl border">
              {rows.map((command) => (
                <ShortcutRow
                  key={command.id}
                  command={command}
                  claimRecorder={claimRecorder}
                />
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function ShortcutRow({
  command,
  claimRecorder,
}: {
  command: CommandDefinition
  claimRecorder: (cancel: () => void) => void
}) {
  const binding = useBinding(command.id)
  const { customHotkeys, setCustomHotkey, resetCustomHotkey, findConflicts } =
    useCustomHotkeys()
  const customized = Object.hasOwn(customHotkeys, command.id)
  const [pending, setPending] = React.useState<{
    binding: Hotkey
    context: HotkeyRecorderValidationContext
  } | null>(null)
  const conflicts = pending
    ? findConflicts(command.id, pending.binding, pending.context)
    : []

  const recorder = useHotkeyRecorder({
    maxSteps: Infinity,
    onRecord: (recorded, context) => {
      // TanStack rejects a conflicting assignment without changing the old one.
      if (setCustomHotkey(command.id, recorded, context).length > 0) {
        setPending({ binding: recorded, context })
      }
    },
    onClear: () => setCustomHotkey(command.id, null),
    // A pause commits too, so a single chord does not need Enter.
    idleTimeoutMs: 1500,
    ignoreInputs: false,
  })

  function startRecording() {
    setPending(null)
    claimRecorder(recorder.cancelRecording)
    recorder.startRecording()
  }

  function apply(replaceOthers: boolean) {
    if (!pending) return
    // Only an explicit Keep both or Replace may override the conflict guard.
    // Publish one snapshot so other tabs never see a half-applied replacement.
    const next = { ...customHotkeys }
    if (replaceOthers) {
      for (const other of conflicts) {
        if (isCommandId(other.id)) next[other.id] = null
      }
    }
    const original = COMMANDS[command.id].defaultHotkey
    if (original && areHotkeysEqual(pending.binding, original))
      delete next[command.id]
    else next[command.id] = pending.binding
    saveHotkeys(next)
    setPending(null)
  }

  return (
    <div className="grid gap-3 px-4 py-3">
      <div className="flex items-center gap-4">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-sm font-medium">{command.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {command.description}
            {command.scope !== "global"
              ? ` · ${SCOPES[command.scope].label}`
              : null}
          </span>
        </div>
        <button
          type="button"
          onClick={
            recorder.isRecording ? recorder.cancelRecording : startRecording
          }
          className={cn(
            "flex h-8 min-w-28 items-center justify-center rounded-lg border px-2 text-xs transition-colors",
            recorder.isRecording
              ? "animate-pulse border-primary text-muted-foreground"
              : "hover:bg-muted"
          )}
          aria-label={`Change shortcut for ${command.name}`}
        >
          {recorder.isRecording ? (
            recorder.steps.length > 0 ? (
              <BindingKeys
                binding={
                  recorder.steps.length === 1
                    ? recorder.steps[0]
                    : recorder.steps
                }
              />
            ) : (
              "Press keys…"
            )
          ) : binding ? (
            <BindingKeys binding={binding} />
          ) : (
            <span className="text-muted-foreground">Not set</span>
          )}
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn(!customized && "invisible")}
          onClick={() => resetCustomHotkey(command.id)}
          aria-label={`Reset shortcut for ${command.name}`}
        >
          <RotateCcwIcon />
        </Button>
      </div>

      {pending ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted px-3 py-2 text-xs">
          <span className="flex-1">
            <span className="font-medium">
              {formatBinding(pending.binding)}
            </span>{" "}
            is already used by{" "}
            {conflicts.map((other) => other.meta?.name ?? other.id).join(", ")}.
          </span>
          <Button size="xs" variant="outline" onClick={() => setPending(null)}>
            Cancel
          </Button>
          <Button size="xs" variant="outline" onClick={() => apply(false)}>
            Keep both
          </Button>
          <Button size="xs" onClick={() => apply(true)}>
            Replace
          </Button>
        </div>
      ) : null}
    </div>
  )
}
