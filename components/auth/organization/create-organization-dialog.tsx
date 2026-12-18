"use client"

import {
  getAdditionalFieldDefaultValues,
  getAdditionalFieldSubmitValues,
  validateStringLength
} from "@better-auth-ui/core"
import type { OrganizationAuthClient } from "@better-auth-ui/core/plugins/organization"
import { useAuth, useAuthPlugin } from "@better-auth-ui/react"
import { useCreateOrganization } from "@better-auth-ui/react/plugins/organization"
import { Briefcase } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"
import { useEffect, useRef, useState } from "react"

import {
  Field,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { organizationPlugin } from "@better-auth-ui/core/plugins/organization"
import {
  getAuthAdditionalFieldValidators,
  isAuthFormFieldInvalid,
  useAuthForm
} from "../auth-form"
import { sanitizeSlug } from "./sanitize-slug"
import { SlugField } from "./slug-field"

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"
const paperPill = `btn-paper inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-45 ${focusRing}`

/** Props for the `CreateOrganizationDialog` component. */
export type CreateOrganizationDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  hideSlug?: boolean
}

export function CreateOrganizationDialog({
  open,
  onOpenChange,
  hideSlug: hideSlugProp
}: CreateOrganizationDialogProps) {
  const { authClient, localization } = useAuth<OrganizationAuthClient>()
  const {
    additionalFields,
    localization: organizationLocalization,
    hideSlug: pluginHideSlug
  } = useAuthPlugin(organizationPlugin)
  const hideSlug = hideSlugProp ?? pluginHideSlug ?? false

  const [slugEdited, setSlugEdited] = useState(false)
  const submissionGeneration = useRef(0)
  const submissionAttemptGeneration = useRef(0)

  const { mutateAsync: createOrganization, isPending } = useCreateOrganization(
    authClient
  )

  const form = useAuthForm({
    defaultValues: {
      additionalFields: getAdditionalFieldDefaultValues(additionalFields),
      name: "",
      slug: ""
    },
    onSubmit: async ({ value }) => {
      const generation = submissionAttemptGeneration.current
      if (generation !== submissionGeneration.current) return
      await createOrganization({
        ...getAdditionalFieldSubmitValues(
          additionalFields,
          value.additionalFields
        ),
        name: value.name,
        slug: hideSlug ? undefined : value.slug
      })
      if (generation === submissionGeneration.current) onOpenChange(false)
    }
  })

  useEffect(() => {
    if (!open) {
      submissionGeneration.current += 1
      form.reset()
      setSlugEdited(false)
    }
  }, [form, open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onOpenChange(false)
        }
      }}
    >
      <div
        className="fixed inset-0 z-40 bg-[rgba(2,7,12,0.72)]"
        aria-hidden
      />
      <div className="relative z-50 w-full max-w-md os-window">
        <div className="os-titlebar flex items-center justify-between gap-3 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Briefcase className="size-3.5" aria-hidden />
            <h3 className="font-mono text-[11px] font-medium text-[var(--fg-ink)]">
              {organizationLocalization.createOrganization}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className={`flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--fg-muted)] hover:text-[var(--fg-ink)] ${focusRing}`}
            aria-label="Close"
          >
            <span className="size-3.5">✕</span>
          </button>
        </div>
        <div className="px-3.5 py-3">
          <p className="font-mono text-[11px] text-[var(--fg-muted)]">
            {organizationLocalization.organizationsDescription}
          </p>
          <form.AppForm>
            <form.AuthFormRoot
              className="flex flex-col gap-4 mt-3"
              onBeforeSubmit={() => {
                submissionAttemptGeneration.current = submissionGeneration.current
              }}
            >
              <div className="flex flex-col gap-4">
                <form.AppField
                  name="name"
                  validators={{
                    onChange: ({ value }) =>
                      validateStringLength(value, {
                        requiredMessage: localization.auth.fieldRequired,
                        trim: true
                      })
                  }}
                >
                  {(field) => {
                    const isInvalid = isAuthFormFieldInvalid(field.state.meta)

                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor="create-organization-name">
                          {organizationLocalization.name}
                        </FieldLabel>

                        <Input
                          id="create-organization-name"
                          name={field.name}
                          placeholder={organizationLocalization.namePlaceholder}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) => {
                            const value = event.target.value
                            field.handleChange(value)
                            if (!slugEdited) {
                              form.setFieldValue("slug", sanitizeSlug(value))
                            }
                          }}
                          aria-invalid={isInvalid}
                          className="min-h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11px] text-[var(--fg-ink)] outline-none focus-visible:border-[var(--red)] disabled:opacity-50"
                        />

                        <field.AuthFormFieldError />
                      </Field>
                    )
                  }}
                </form.AppField>

                {!hideSlug && (
                  <form.AppField name="slug">
                    {(field) => (
                      <SlugField
                        id="create-organization-slug"
                        value={field.state.value}
                        onChange={(value) => {
                          field.handleChange(value)
                          setSlugEdited(true)
                        }}
                      />
                    )}
                  </form.AppField>
                )}

                {additionalFields.map((configuredField) => (
                  <form.AppField
                    key={configuredField.name}
                    name={`additionalFields.${configuredField.name}`}
                    validators={getAuthAdditionalFieldValidators(
                      configuredField,
                      localization.auth.fieldRequired
                    )}
                  >
                    {(field) => (
                      <field.AuthFormAdditionalField
                        field={configuredField}
                        optionalLabel={localization.settings.optional}
                      />
                    )}
                  </form.AppField>
                ))}
              </div>

              <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className={paperPill}
                >
                  {localization.settings.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`${paperPill} text-[var(--red)] border-[var(--red)]/50 hover:bg-[var(--red)]/10`}
                >
                  {isPending ? (
                    <Spinner className="size-3.5 mr-1.5" />
                  ) : null}
                  {organizationLocalization.createOrganization}
                </button>
              </div>
            </form.AuthFormRoot>
          </form.AppForm>
        </div>
      </div>
    </div>
  )
}
