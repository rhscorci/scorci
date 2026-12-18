import { SiteJsonLd } from "@/components/marketing/site-json-ld"
import { MarketingShell } from "@/components/marketing/shell"
import { announcementBootScript } from "@/lib/announcement"

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: announcementBootScript }} />
      <SiteJsonLd />
      <MarketingShell>{children}</MarketingShell>
    </>
  )
}
