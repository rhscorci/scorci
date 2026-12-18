"use client"

import type { SettingsView } from "@better-auth-ui/core"
import { useAuth, useAuthenticate } from "@better-auth-ui/react"
import { ChevronLeft, Shield, User } from "lucide-react"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "cn"
import { AccountSettings } from "./account/account-settings"
import { SecuritySettings } from "./security/security-settings"

const workspaceViews = new Set(["organizations", "billing"])

const settingsItem =
  "h-11! w-full flex-none! cursor-pointer justify-start gap-2 rounded-md bg-transparent px-2.5 text-sm font-normal text-[var(--fg-muted)] shadow-none hover:bg-[var(--bg-chrome)] hover:text-[var(--fg-ink)] data-active:bg-[var(--bg-chrome)] data-active:text-[var(--fg-ink)] data-active:shadow-none focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)] after:hidden! [&_svg]:text-[var(--fg-muted)]"

const groupLabel =
  "px-2.5 pt-4 pb-1 font-mono text-[11px] text-[var(--fg-muted)] first:pt-0"

export type SettingsProps = {
  className?: string
  path?: string
  /** @remarks `SettingsView` */
  view?: SettingsView
  hideNav?: boolean
  /** Mobile entry: show the section list first. Desktop layout ignores this. */
  openMenu?: boolean
}

type SettingsTab = {
  key: string
  view: string
  label: ReactNode
  onClick: () => void
}

/**
 * Renders the settings UI and activates the appropriate settings view based on `view` or `path`.
 *
 * @param className - Additional CSS class names applied to the root container
 * @param path - Route path used to resolve which settings view to activate when `view` is not provided
 * @param view - Explicit settings view to activate (for example, `"account"` or `"security"`)
 * @param hideNav - When `true`, hides the settings navigation tabs
 * @returns A JSX element rendering the settings layout and the selected settings panel
 */
export function Settings({
  className,
  view,
  path,
  hideNav,
  openMenu = false,
}: SettingsProps) {
  const { authClient, basePaths, localization, viewPaths, plugins, navigate } =
    useAuth()
  useAuthenticate(authClient)

  if (!view && !path) {
    throw new Error("[Better Auth UI] Either `view` or `path` must be provided")
  }

  const currentView = useMemo(() => {
    if (view) return view
    if (!path) return undefined

    const match = [
      viewPaths.settings,
      ...plugins.map((plugin) => plugin.viewPaths?.settings)
    ]
      .flatMap((source) => Object.entries(source ?? {}))
      .find(([, segment]) => segment === path)

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the keys come from SettingsViewPaths objects; Object.entries widens them to string
    return match?.[0] as SettingsView | undefined
  }, [view, path, viewPaths.settings, plugins])

  const [picking, setPicking] = useState(openMenu)
  const initialView = useRef(currentView)
  useEffect(() => {
    if (openMenu && currentView === initialView.current) return
    setPicking(false)
  }, [currentView, openMenu])

  const pluginTabs = plugins.flatMap(
    (plugin) =>
      plugin.settingsTabs?.map((settingsTab) => ({
        key: `${plugin.id}-${settingsTab.view}`,
        view: settingsTab.view,
        label: settingsTab.label,
        onClick: () => {
          navigate({
            to: `${basePaths.settings}/${plugin.viewPaths?.settings?.[settingsTab.view]}`
          })
        }
      })) ?? []
  )

  if (!currentView) {
    const validPaths = [
      viewPaths.settings,
      ...plugins.map((plugin) => plugin.viewPaths?.settings)
    ]
      .flatMap((source) => Object.values({ ...source }))
      .join(", ")
    throw new Error(
      `[Better Auth UI] Unknown settings path "${path}". Valid paths are: ${validPaths}`
    )
  }

  const youTabs: SettingsTab[] = [
    {
      key: "account",
      view: "account",
      label: (
        <>
          <User aria-hidden />
          <span className="truncate">{localization.settings.account}</span>
        </>
      ),
      onClick: () => {
        navigate({
          to: `${basePaths.settings}/${viewPaths.settings.account}`
        })
      }
    },
    {
      key: "security",
      view: "security",
      label: (
        <>
          <Shield aria-hidden />
          <span className="truncate">{localization.settings.security}</span>
        </>
      ),
      onClick: () => {
        navigate({
          to: `${basePaths.settings}/${viewPaths.settings.security}`
        })
      }
    },
    ...pluginTabs.filter((tab) => !workspaceViews.has(tab.view))
  ]
  const workspaceTabs = pluginTabs.filter((tab) =>
    workspaceViews.has(tab.view)
  )

  return (
    <Tabs
      value={currentView}
      orientation="vertical"
      data-settings
      className={cn(
        "w-full items-start gap-6 max-md:flex-col md:gap-10",
        className
      )}
    >
      <div
        className={cn(
          "w-full shrink-0 md:sticky md:top-12 md:w-[11.5rem]",
          hideNav && "hidden",
          !picking && "max-md:hidden"
        )}
      >
        <TabsList
          variant="line"
          aria-label={localization.settings.settings}
          className="h-auto w-full flex-col items-stretch justify-start gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5"
        >
          <div role="presentation" className={groupLabel} aria-hidden>
            you
          </div>
          {youTabs.map((tab) => (
            <SettingsTabButton
              key={tab.key}
              tab={tab}
              onPick={() => setPicking(false)}
            />
          ))}
          {workspaceTabs.length > 0 && (
            <>
              <div role="presentation" className={groupLabel} aria-hidden>
                workspace
              </div>
              {workspaceTabs.map((tab) => (
                <SettingsTabButton
                  key={tab.key}
                  tab={tab}
                  onPick={() => setPicking(false)}
                />
              ))}
            </>
          )}
        </TabsList>
      </div>

      <div
        className={cn(
          "w-full min-w-0 max-w-2xl flex-1",
          picking && "max-md:hidden"
        )}
      >
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="mb-5 inline-flex min-h-11 items-center gap-1 text-sm text-[var(--fg-muted)] md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {localization.settings.settings}
        </button>
        <TabsContent value="account" tabIndex={-1}>
          <AccountSettings />
        </TabsContent>

        <TabsContent value="security" tabIndex={-1}>
          <SecuritySettings />
        </TabsContent>

        {plugins.flatMap((plugin) =>
          plugin.settingsTabs?.map((settingsTab) => (
            <TabsContent
              key={`${plugin.id}-${settingsTab.view}`}
              value={settingsTab.view}
              tabIndex={-1}
            >
              <settingsTab.component />
            </TabsContent>
          ))
        )}
      </div>
    </Tabs>
  )
}

function SettingsTabButton({
  tab,
  onPick,
}: {
  tab: SettingsTab
  onPick: () => void
}) {
  return (
    <TabsTrigger
      value={tab.view}
      className={settingsItem}
      onClick={() => {
        onPick()
        tab.onClick()
      }}
    >
      <span className="flex min-w-0 items-center gap-2 overflow-hidden [&_span]:truncate">
        {tab.label}
      </span>
    </TabsTrigger>
  )
}
