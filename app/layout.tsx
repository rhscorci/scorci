import { Albert_Sans, JetBrains_Mono } from "next/font/google"

import "./globals.css"
import "./scorci-ui.css"
import "./scorci-cx.css"
import "./scorci.css"
import { Providers } from "@/components/providers"
import { ThemeProvider } from "@/components/theme-provider"
import { rootMetadata } from "@/lib/site"
import { cn } from "@/lib/utils"

export const metadata = rootMetadata()

// Albert Sans on every page, as on the landing; mono only for code and addresses
const fontSans = Albert_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-sans",
})

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased font-sans",
        fontSans.variable,
        fontMono.variable
      )}
    >
      <body>
        <ThemeProvider>
          <Providers>{children}</Providers>
        </ThemeProvider>
      </body>
    </html>
  )
}
