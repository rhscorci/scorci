import "server-only"

import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Per tool-call context for the MCP server. The registerTool wrapper opens it; resolveTargetDesktop fills in which
 * desktop (main or a worker) the call ran on, and recordAuditEvent leaves the summary it wrote, so the wrapper can
 * deliver steer notes and record a replay frame for exactly that target after the handler returns.
 */
export type ToolCallContext = {
  userId: string
  tool: string
  /** Worker id the agent asked for with the `worker` argument; undefined = main desktop. */
  worker?: string
  target?: { desktopId: string; sandboxId: string; workerId: string | null }
  audit?: { summary: string; status: string }
}

const store = new AsyncLocalStorage<ToolCallContext>()

export function runWithToolContext<T>(
  ctx: ToolCallContext,
  fn: () => Promise<T>
): Promise<T> {
  return store.run(ctx, fn)
}

export function toolContext(): ToolCallContext | undefined {
  return store.getStore()
}
