import type { Metadata } from "next"

import { SharedReplay } from "@/components/desktop/shared-replay"
import { BRAND } from "@/lib/brand"

export const metadata: Metadata = {
  title: `Shared replay — ${BRAND.name}`,
  description: `A recorded agent run on ${BRAND.name}, step by step.`,
  robots: { index: false },
}

export default async function SharedReplayPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <SharedReplay token={token} />
}
