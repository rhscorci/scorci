import { ImageResponse } from "next/og"

import { MarkIcon } from "@/lib/og-card"

export const size = {
  width: 192,
  height: 192,
}

export const contentType = "image/png"

export default function Icon() {
  return new ImageResponse(<MarkIcon size={size.width} />, {
    ...size,
  })
}
