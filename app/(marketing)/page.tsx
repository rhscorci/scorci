import { ksSans, ksSerif } from "@/components/scorci/fonts"
import { ScorciHome } from "@/components/scorci/home"
import { PLAN_CATALOG } from "@/lib/plans"
import { mcpUrl, pageMetadata, SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site"

export const metadata = pageMetadata({
  absoluteTitle: SITE_TITLE,
  description: SITE_DESCRIPTION,
  path: "/",
})

const plan = (id: "free" | "personal") => {
  const p = PLAN_CATALOG[id]
  return {
    calls: p.dailyMcpCallsLimit,
    snapshots: p.maxSnapshots,
    workers: p.maxWorkers,
    replayDays: p.replayRetentionDays,
  }
}

export default function Page() {
  return (
    <ScorciHome
      mcp={mcpUrl()}
      plans={{ free: plan("free"), personal: plan("personal") }}
      fontClass={`${ksSerif.variable} ${ksSans.variable}`}
    />
  )
}
