import type { ReactNode } from "react"

import { cn } from "cn"

import Link from "next/link"

import { KsMark } from "@/components/scorci/home"

export const productNavLink =
  "text-[var(--fg-muted)] transition-colors hover:text-[var(--fg-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"

export const productIconButton =
  "relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-[var(--fg-muted)] transition-colors before:absolute before:-inset-2 before:content-[''] hover:bg-[rgba(26,21,18,0.06)] hover:text-[var(--fg-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)] sm:before:hidden"

/** The product screens' bar: the landing's flat white nav, with the screen's own controls on the right. */
export function ProductHeader({
  meta,
  children,
  className,
}: {
  meta?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <header className="app-bar sticky top-0 z-40">
      <div
        className={cn(
          "mx-auto flex h-16 items-center justify-between gap-3 px-4 text-[13.5px] sm:px-6",
          className
        )}
      >
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" className="app-brand" aria-label="Scorci home">
            <KsMark />
            <b>scorci</b>
          </Link>
          {meta}
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {children}
        </div>
      </div>
    </header>
  )
}
