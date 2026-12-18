"use client"

import type { OrganizationAuthClient } from "@better-auth-ui/core/plugins/organization"
import { useAuth, useAuthPlugin, useSession } from "@better-auth-ui/react"
import {
  useActiveOrganization,
  useListOrganizations,
  useSetActiveOrganization
} from "@better-auth-ui/react/plugins/organization"
import type { Organization } from "better-auth/client"
import { ChevronsUpDown, PlusCircle } from "lucide-react"
import { type ComponentProps, type ReactElement, useState } from "react"

import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { organizationPlugin } from "@better-auth-ui/core/plugins/organization"
import { cn } from "cn"
import { UserView } from "../user/user-view"
import { CreateOrganizationDialog } from "./create-organization-dialog"
import { OrganizationView } from "./organization-view"

/** Props for the `OrganizationSwitcher` component. */
export type OrganizationSwitcherProps = {
  className?: string
  align?: "center" | "end" | "start"
  side?: "top" | "right" | "bottom" | "left"
  sideOffset?: number
  trigger?: ReactElement<ComponentProps<typeof DropdownMenuTrigger>>
  hideCreate?: boolean
  hidePersonal?: boolean
  hideSettings?: boolean
  /** Account settings row. `mobile` shows it only below `md`, so a header link can own the desktop door. */
  menuSettings?: "mobile"
  /** Last row. Caller owns the auth call. */
  onSignOut?: () => void | Promise<void>
  hideSlug?: boolean
  /** Fits a 36px product bar: smaller logo, truncated name. */
  compact?: boolean
  setActive?: (organization: Organization | null) => void
}

/**
 * Renders an organizations dropdown with a trigger button,
 * header summary, and a menu of organizations to switch to.
 */
export function OrganizationSwitcher({
  className,
  align,
  side,
  sideOffset,
  hideCreate,
  hidePersonal,
  hideSettings,
  menuSettings,
  onSignOut,
  hideSlug: hideSlugProp,
  compact = false,
  setActive,
  trigger
}: OrganizationSwitcherProps) {
  const { authClient, navigate, basePaths, localization, viewPaths, Link } =
    useAuth<OrganizationAuthClient>()
  const { data: session, isPending: sessionPending } = useSession(authClient)
  const {
    localization: organizationLocalization,
    viewPaths: organizationViewPaths,
    slug,
    slugPrefix,
    hideSlug: pluginHideSlug
  } = useAuthPlugin(organizationPlugin)
  const hideSlug = hideSlugProp ?? pluginHideSlug ?? true

  const { data: activeOrganization, isPending: activeOrganizationPending } =
    useActiveOrganization(authClient)

  const { data: organizations, isPending: organizationsPending } =
    useListOrganizations(authClient)

  const { mutate: setActiveOrganization } = useSetActiveOrganization(authClient)

  const isPending =
    sessionPending ||
    (!!session && (organizationsPending || activeOrganizationPending))

  const [createOpen, setCreateOpen] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)

  const otherOrganizations =
    organizations?.filter(
      (organization) => organization.id !== activeOrganization?.id
    ) ?? []

  function handleSetActive(organization: Organization | null) {
    setDropdownOpen(false)

    if (setActive) {
      setActive(organization)
    } else if (slug !== undefined) {
      navigate({
        to: organization
          ? `${basePaths.organization}/${slugPrefix}${organization.slug}/${organizationViewPaths.organization.settings}`
          : `${basePaths.settings}/${viewPaths.settings.account}`
      })
    } else {
      setActiveOrganization({ organizationId: organization?.id ?? null })
    }
  }

  return (
    <>
      <DropdownMenu open={dropdownOpen} onOpenChange={setDropdownOpen}>
        {trigger ?? (
          <DropdownMenuTrigger
            className={cn(
              buttonVariants({
                variant: "ghost",
                size: compact ? "xs" : undefined,
              }),
              compact
                ? "max-w-20 min-w-0 shrink gap-1 overflow-hidden px-1 font-normal sm:max-w-44"
                : "h-auto p-2 text-left",
              className
            )}
            disabled={!session || isPending}
          >
            {isPending ? (
              <OrganizationView
                isPending
                hideRole
                hideSlug={hideSlug}
                size={compact ? "sm" : "md"}
              />
            ) : activeOrganization ? (
              <OrganizationView
                hideRole
                hideSlug={hideSlug}
                size={compact ? "sm" : "md"}
              />
            ) : session && !hidePersonal ? (
              <UserView
                hideSubtitle={hideSlug}
                className={compact ? "gap-1.5 [&_.size-8]:size-5" : undefined}
              />
            ) : (
              <OrganizationView
                hideRole
                hideSlug={hideSlug}
                size={compact ? "sm" : "md"}
                organization={{ name: organizationLocalization.organization }}
              />
            )}

            <ChevronsUpDown
              className={cn(
                "shrink-0 text-[var(--fg-muted)]",
                compact ? "size-3" : "size-4"
              )}
            />
          </DropdownMenuTrigger>
        )}

        <DropdownMenuContent
          align={align}
          side={side}
          sideOffset={sideOffset ?? 8}
          className="os-window w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl bg-[var(--bg-surface)] p-0 text-[var(--fg-ink)] shadow-[var(--window-shadow)] ring-0"
        >
          {activeOrganization ? (
            <div className="flex items-center gap-3 px-3 py-2.5">
              <OrganizationView
                className="min-w-0 flex-1"
                hideRole
                hideSlug={hideSlug}
                organization={activeOrganization}
              />
              {!hideSettings ? (
                <Link
                  href={
                    slug
                      ? `${basePaths.organization}/${slugPrefix}${slug}/${organizationViewPaths.organization.settings}`
                      : `${basePaths.organization}/${organizationViewPaths.organization.settings}`
                  }
                  className="shrink-0 font-mono text-[11px] text-[var(--red)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"
                >
                  {organizationLocalization.manage}
                </Link>
              ) : null}
            </div>
          ) : !isPending && session?.user && !hidePersonal ? (
            <div className="flex items-center gap-3 px-3 py-2.5">
              <UserView className="min-w-0 flex-1" hideSubtitle={hideSlug} />
              {!hideSettings ? (
                <Link
                  href={`${basePaths.settings}/${viewPaths.settings.account}`}
                  className="shrink-0 font-mono text-[11px] text-[var(--red)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"
                >
                  {localization.settings.settings}
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="border-t border-[var(--border-subtle)] p-1.5">
            {!!activeOrganization && !hidePersonal ? (
              <DropdownMenuItem
                className="rounded-lg px-2 py-1.5 focus:bg-[var(--bg-chrome)] focus:text-[var(--fg-ink)]"
                onClick={() => {
                  handleSetActive(null)
                }}
              >
                <UserView hideSubtitle={hideSlug} />
              </DropdownMenuItem>
            ) : null}

            {otherOrganizations.map((organization) => (
              <DropdownMenuItem
                key={organization.id}
                className="rounded-lg px-2 py-1.5 focus:bg-[var(--bg-chrome)] focus:text-[var(--fg-ink)]"
                onClick={() => {
                  handleSetActive(organization)
                }}
              >
                <OrganizationView
                  hideRole
                  hideSlug={hideSlug}
                  organization={organization}
                />
              </DropdownMenuItem>
            ))}

            {!hideCreate ? (
              <DropdownMenuItem
                className="rounded-lg px-2 py-1.5 text-[13px] text-[var(--fg-ink)] focus:bg-[var(--bg-chrome)] focus:text-[var(--fg-ink)]"
                onClick={() => {
                  setDropdownOpen(false)
                  setCreateOpen(true)
                }}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-paper)] text-[var(--red)]">
                  <PlusCircle className="size-3.5" />
                </span>
                {organizationLocalization.createOrganization}
              </DropdownMenuItem>
            ) : null}
          </div>
          {session && (menuSettings === "mobile" || onSignOut) ? (
            <div className="border-t border-[var(--border-subtle)] p-1.5">
              {menuSettings === "mobile" ? (
                <DropdownMenuItem
                  className="min-h-11 rounded-lg px-2 text-[13px] text-[var(--fg-ink)] focus:bg-[var(--bg-chrome)] focus:text-[var(--fg-ink)] md:hidden"
                  onClick={() => {
                    setDropdownOpen(false)
                    navigate({
                      to: `${basePaths.settings}/${viewPaths.settings.account}?menu=1`,
                    })
                  }}
                >
                  settings
                </DropdownMenuItem>
              ) : null}
              {onSignOut ? (
                <DropdownMenuItem
                  className="min-h-11 rounded-lg px-2 text-[13px] text-[var(--fg-ink)] focus:bg-[var(--bg-chrome)] focus:text-[var(--fg-ink)]"
                  onClick={() => {
                    setDropdownOpen(false)
                    void onSignOut()
                  }}
                >
                  sign out
                </DropdownMenuItem>
              ) : null}
            </div>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <CreateOrganizationDialog
        hideSlug={hideSlug}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
    </>
  )
}
