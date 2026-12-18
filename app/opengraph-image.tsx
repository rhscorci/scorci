import { ImageResponse } from "next/og"

import { OgCard, ogContentType, ogSize } from "@/lib/og-card"
import { mcpUrl, SITE_TITLE } from "@/lib/site"

export const alt = SITE_TITLE
export const size = ogSize
export const contentType = ogContentType

export default function OpenGraphImage() {
  return new ImageResponse(<OgCard endpoint={mcpUrl()} />, {
    ...size,
  })
}
