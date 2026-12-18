import { noIndexMetadata } from "@/lib/site"

export const metadata = noIndexMetadata

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
