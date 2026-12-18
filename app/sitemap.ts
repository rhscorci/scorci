import type { MetadataRoute } from "next"

import { absoluteUrl, PUBLIC_PATHS } from "@/lib/site"

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.map((path) => ({
    url: absoluteUrl(path),
    priority: path === "/" ? 1 : 0.6,
  }))
}
