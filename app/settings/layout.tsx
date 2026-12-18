import { noIndexMetadata } from "@/lib/site"

export const metadata = noIndexMetadata

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
