export const VNC_DOCUMENT_PREFIX = "/api/desktop/vnc/"

export type PostHogIdentityAction = "identify" | "reset" | "skip"

export function isVncDocumentPath(pathname: string): boolean {
  return pathname.startsWith(VNC_DOCUMENT_PREFIX)
}

export function posthogIdentityAction(input: {
  userId: string | null
  sessionPending: boolean
  knownUserId: string | null
  sdkIdentified: boolean
}): { action: PostHogIdentityAction; knownUserId: string | null } {
  if (input.sessionPending) {
    return { action: "skip", knownUserId: input.knownUserId }
  }

  if (input.userId) {
    if (input.knownUserId === input.userId) {
      return { action: "skip", knownUserId: input.knownUserId }
    }
    return { action: "identify", knownUserId: input.userId }
  }

  if (input.knownUserId || input.sdkIdentified) {
    return { action: "reset", knownUserId: null }
  }

  return { action: "skip", knownUserId: null }
}
