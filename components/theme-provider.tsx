"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

// Scorci has one look: bone paper, warm ink, lacquer red. The theme is pinned to light,
// so system dark mode and stored choices never switch it.
function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  // next-themes injects a <script> for no-flash. React 19 warns when that
  // tag is created on the client. Keep the real script for SSR only.
  const scriptProps =
    typeof window === "undefined"
      ? undefined
      : { type: "application/json" as const }

  return (
    <NextThemesProvider
      attribute="class"
      forcedTheme="light"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
      {...props}
      scriptProps={scriptProps}
    >
      {children}
    </NextThemesProvider>
  )
}

export { ThemeProvider }
