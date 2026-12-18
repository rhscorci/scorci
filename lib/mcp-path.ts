export const MCP_PATH = "/mcp"

export function mcpEndpoint(origin: string): string {
  return `${origin.replace(/\/$/, "")}${MCP_PATH}`
}
