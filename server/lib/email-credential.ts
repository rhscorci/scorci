// Email sign-up is open; flows that need an outgoing email stay closed until a
// mail provider exists.
const BLOCKED_EMAIL_PATHS = new Set([
  "/api/auth/request-password-reset",
  "/api/auth/reset-password",
  "/api/auth/change-email",
  "/api/auth/send-verification-email",
  "/api/auth/verify-email",
])

export function isDisabledEmailCredentialRequest(url: string): boolean {
  const path = new URL(url).pathname.replace(/\/$/, "") || "/"
  if (BLOCKED_EMAIL_PATHS.has(path)) return true
  return path.startsWith("/api/auth/reset-password/")
}
