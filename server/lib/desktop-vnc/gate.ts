import { microsandboxVncPort } from "../desktop-runtime/microsandbox-address"

export type VncProxyDecision =
  | {
      ok: true
      sandboxId: string
      upstreamPort: number
      /** Set for remote runtimes (E2B); local microsandbox uses upstreamPort. */
      upstream?: {
        httpBase: string
        wsUrl: string
        headers: Record<string, string>
      }
    }
  | {
      ok: false
      status: 401 | 403 | 404 | 409
      code: string
      message: string
    }

export function decideVncProxy(input: {
  sessionUserId: string | null
  desktop: {
    userId: string
    sandboxId: string | null
    status: string
  } | null
  stream:
    | { ok: true }
    | { ok: false; status: 403 | 404; code: string; message: string }
    | null
}): VncProxyDecision {
  if (input.sessionUserId === null) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Authentication required",
    }
  }

  if (
    input.desktop === null ||
    (input.stream && !input.stream.ok && input.stream.status === 404)
  ) {
    return {
      ok: false,
      status: 404,
      code: "DESKTOP_NOT_FOUND",
      message: "Desktop not found.",
    }
  }

  if (!input.stream || !input.stream.ok) {
    return {
      ok: false,
      status: input.stream?.status ?? 403,
      code: input.stream?.code ?? "FORBIDDEN",
      message: input.stream?.message ?? "Access denied for this desktop.",
    }
  }

  if (input.desktop.status !== "running" || !input.desktop.sandboxId) {
    return {
      ok: false,
      status: 409,
      code: "DESKTOP_NOT_RUNNING",
      message: "Desktop is not running.",
    }
  }

  return {
    ok: true,
    sandboxId: input.desktop.sandboxId,
    upstreamPort: microsandboxVncPort(input.desktop.sandboxId),
  }
}
