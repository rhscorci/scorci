const NAME_LIMIT = 128
const PORT_BASE = 20_000
const PORT_SPAN = 1_000

export function microsandboxName(userId: string): string {
  const suffix =
    userId
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "default"
  return `desk-${suffix}`.slice(0, NAME_LIMIT).replace(/-+$/g, "")
}

export function microsandboxVncPort(name: string): number {
  let hash = 0
  for (const char of name) {
    hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  }
  return PORT_BASE + (hash % PORT_SPAN)
}

export function microsandboxVncUrl(
  name: string,
  host: string,
  options?: { viewOnly?: boolean }
): string {
  const viewOnly = options?.viewOnly ? "&view_only=true" : ""
  const port = microsandboxVncPort(name)
  return `http://${host}:${port}/vnc.html?autoconnect=true&resize=scale${viewOnly}`
}
