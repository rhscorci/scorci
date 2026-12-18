const METADATA_SUMMARY =
  /^(type|shell) \((?:\d+ characters(?:, [^)]+)?|legacy content removed)\)$/

const PRESS_METADATA = / press \((?:\d+ characters|legacy content removed)\)/

const CODE_SUMMARIES = new Set([
  "code submitted",
  "code submit failed",
  "code submit rejected",
  "code submit rejected: page changed",
])

export function characterAudit(
  action: string,
  length: number,
  notes: readonly string[] = []
): string {
  const extra = notes.length > 0 ? `, ${notes.join(", ")}` : ""
  return `${action} (${length} characters${extra})`
}

export function scrubAuditSummary(
  tool: string,
  summary: string
): string | null {
  if (tool === "desktop_type" || tool === "desktop_shell") {
    if (METADATA_SUMMARY.test(summary)) return null
    const action = tool === "desktop_type" ? "type" : "shell"
    return `${action} (legacy content removed)`
  }

  if (tool === "desktop_browser" || tool === "desktop_ui") {
    if (!/ press /.test(summary) || PRESS_METADATA.test(summary)) return null
    return summary.replace(/ press [\s\S]*$/, " press (legacy content removed)")
  }

  if (tool === "desktop_screenshot") {
    if (summary.length <= 200 && !summary.includes("base64")) return null
    return "screenshot (legacy content removed)"
  }

  if (tool === "human.help.code") {
    if (CODE_SUMMARIES.has(summary)) return null
    return "code submit (legacy content removed)"
  }

  return null
}
