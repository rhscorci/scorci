export function decideTeammateDesktopAccess(input: {
  viewerUserId: string
  ownerUserId: string
  sharedWithOrg: boolean
}): { ok: true } | { ok: false; code: "DESKTOP_PRIVATE" } {
  if (input.viewerUserId === input.ownerUserId) return { ok: true }
  if (input.sharedWithOrg) return { ok: true }
  return { ok: false, code: "DESKTOP_PRIVATE" }
}
