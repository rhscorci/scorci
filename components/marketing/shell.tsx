"use client"

import { usePathname } from "next/navigation"

import { KsFootLine, KsNav } from "@/components/scorci/chrome"
import { ksSans } from "@/components/scorci/fonts"

/** The public pages. The landing draws its own nav and footer; every other page gets the Scorci frame. */
export function MarketingShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  if (path === "/") return <main id="main">{children}</main>
  return (
    <div className={`ks-home ks-page ${ksSans.variable}`}>
      <KsNav current={path} />
      <main id="main">{children}</main>
      <KsFootLine />
    </div>
  )
}
