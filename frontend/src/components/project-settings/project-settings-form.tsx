import * as React from "react"
import { useStore } from "@tanstack/react-form"

import { ActionButton } from "@/components/app-ui/action-button"
import {
  EditorCollapseButton,
  EditorDoneButton,
  EditorExpandButton,
} from "@/components/app-ui/editor-panel"
import { CompactField } from "@/components/app-ui/field-controls"
import { HotkeyText } from "@/components/hotkey-hint"
import { AssigneeCombobox } from "@/components/milestones/assignee-combobox"
import { FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { bindingKey, getBinding } from "@/lib/commands"
import type { ProjectSettings } from "@/lib/project-settings"
import { cn } from "@/lib/utils"

import {
  SAVE_STATUS,
  projectSettingsFormOptions,
  submitOnce,
  validateProjectName,
  withForm,
  type SaveState,
} from "./form"

// Loaded lazily because the editor is the largest dependency in the app.
const DescriptionEditor = React.lazy(
  () => import("@/components/create-project/description-editor")
)

// Paper: "General Section" of 05 — Project Settings, and the same expanded
// description layout as the Create Project dialog. Expanding covers the page
// with the full editor while the fields stay mounted in the same place in
// the tree, so the edits, the selection and the undo history carry over.

const EMPTY_VALUES = { project_name: "", lead: "", description: "" }

export const ProjectSettingsForm = withForm({
  ...projectSettingsFormOptions(EMPTY_VALUES),
  props: {
    settings: {} as ProjectSettings,
    state: "pristine" as SaveState,
    expanded: false,
    descriptionRevision: 0,
    error: null as string | null,
    onExpand: () => {},
    onCollapse: () => {},
  },
  render: function ProjectSettingsFormView({
    form,
    settings,
    state,
    expanded,
    descriptionRevision,
    error,
    onExpand,
    onCollapse,
  }) {
    const submitting = useStore(form.store, (s) => s.isSubmitting)

    return (
      <form
        className={
          expanded
            ? "fixed inset-0 z-50 flex flex-col bg-background"
            : "flex flex-col"
        }
        aria-label={expanded ? "Project description" : undefined}
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          // Some of the editor package's controls are plain <button>s, which
          // default to type="submit" inside a form.
          const { submitter } = event.nativeEvent as SubmitEvent
          if (submitter?.closest(".envision-rte")) return
          void submitOnce(form)
        }}
        onKeyDownCapture={(event) => {
          // ProseMirror claims every Escape, so the document-level hotkey
          // may never see one pressed in the editor. Handle it here first,
          // unless one of the editor's own popups (link dialog, "/" menu) is
          // open and should take it instead.
          if (
            expanded &&
            event.key === "Escape" &&
            bindingKey(getBinding("projectSettings.collapseDescription")) ===
              "Escape" &&
            !document.querySelector("[data-richtext-portal]")
          ) {
            event.preventDefault()
            onCollapse()
          }
        }}
      >
        {expanded ? (
          <header className="flex shrink-0 items-center justify-between gap-4 border-b px-8 py-6">
            <div className="flex flex-col gap-1.5">
              <h2 className="text-2xl font-semibold tracking-tight">
                Project description
              </h2>
              <p className="text-sm text-muted-foreground">
                {settings.project_name} · Project settings
              </p>
            </div>
            <EditorCollapseButton
              command="projectSettings.toggleDescription"
              onClick={onCollapse}
            />
          </header>
        ) : null}

        <div
          className={
            expanded
              ? "flex min-h-0 flex-1 flex-col"
              : "flex flex-col gap-6 border-t pt-8 md:flex-row md:gap-12"
          }
        >
          {expanded ? null : (
            <div className="flex shrink-0 flex-col gap-1.5 md:w-54">
              <h2 className="text-base font-semibold">General</h2>
              <p className="text-compact leading-5 text-muted-foreground">
                Set the project name, lead and description.
              </p>
            </div>
          )}

          <FieldGroup
            className={expanded ? "min-h-0 flex-1 gap-0" : "grow gap-6"}
          >
            <form.Field
              name="project_name"
              validators={{
                onChange: ({ value }) => validateProjectName(value),
              }}
            >
              {(field) => {
                const fieldError = field.state.meta.errors.find(
                  (item): item is string => typeof item === "string"
                )
                return (
                  <CompactField
                    className={expanded ? "hidden" : undefined}
                    data-invalid={fieldError ? true : undefined}
                  >
                    <FieldLabel htmlFor="project-settings-name">
                      Project name
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FieldLabel>
                    <Input
                      id="project-settings-name"
                      name="project_name"
                      autoComplete="off"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={fieldError ? true : undefined}
                      className="h-10.5 rounded-lg"
                    />
                    <FieldError>{fieldError}</FieldError>
                  </CompactField>
                )
              }}
            </form.Field>

            <form.Field name="lead">
              {(field) => (
                <CompactField className={expanded ? "hidden" : undefined}>
                  <div className="flex items-center gap-2">
                    <FieldLabel htmlFor="project-settings-lead">
                      Project lead
                    </FieldLabel>
                    <span className="text-xs text-muted-foreground">
                      Optional
                    </span>
                  </div>
                  <AssigneeCombobox
                    id="project-settings-lead"
                    project={settings.name}
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    current={settings.lead}
                    emptyLabel="No lead"
                  />
                </CompactField>
              )}
            </form.Field>

            <form.Field name="description">
              {(field) => (
                <CompactField
                  className={expanded ? "min-h-0 flex-1" : undefined}
                >
                  {expanded ? null : (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FieldLabel id="project-settings-description-label">
                          Description
                        </FieldLabel>
                        <span className="text-xs text-muted-foreground">
                          Optional
                        </span>
                      </div>
                      <EditorExpandButton
                        command="projectSettings.toggleDescription"
                        disabled={submitting}
                        onClick={onExpand}
                      />
                    </div>
                  )}
                  <React.Suspense
                    fallback={
                      expanded ? (
                        <div className="flex min-h-0 flex-1 flex-col gap-4 px-12 py-10">
                          <Skeleton className="h-8 w-1/3" />
                          <Skeleton className="h-5 w-2/3" />
                          <Skeleton className="h-5 w-1/2" />
                        </div>
                      ) : (
                        <Skeleton className="h-28 rounded-xl" />
                      )
                    }
                  >
                    <DescriptionEditor
                      value={field.state.value}
                      revision={descriptionRevision}
                      onChange={(html) => field.handleChange(html)}
                      onBlur={field.handleBlur}
                      expanded={expanded}
                    />
                  </React.Suspense>
                </CompactField>
              )}
            </form.Field>

            {error && !expanded ? <FieldError>{error}</FieldError> : null}

            {expanded ? null : (
              <div className="flex items-center justify-end gap-2.5">
                <p
                  className={cn(
                    "grow text-xs",
                    state === "missing-name"
                      ? "text-destructive"
                      : "text-muted-foreground"
                  )}
                  aria-live="polite"
                >
                  {SAVE_STATUS[state]}
                </p>
                <ActionButton
                  type="submit"
                  size="md"
                  className="px-4.5"
                  disabled={state !== "dirty"}
                >
                  Save changes
                </ActionButton>
              </div>
            )}
          </FieldGroup>
        </div>

        {expanded ? (
          <footer className="flex shrink-0 items-center justify-between gap-4 border-t px-8 py-5">
            <div className="flex flex-col gap-1">
              <span className="text-sm">
                {SAVE_STATUS[state === "missing-name" ? "dirty" : state]}
              </span>
              <span className="text-xs text-muted-foreground">
                <span className="max-md:hidden">
                  <HotkeyText command="projectSettings.collapseDescription" />{" "}
                  to return to settings ·{" "}
                </span>
                Nothing saves until you save
              </span>
            </div>
            <EditorDoneButton onClick={onCollapse} />
          </footer>
        ) : null}
      </form>
    )
  },
})
