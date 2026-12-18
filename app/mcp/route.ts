import { handleMcpRequest } from "@/server/routes/mcp"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const handle = (request: Request) => handleMcpRequest(request)

export const GET = handle
export const POST = handle
export const PUT = handle
export const DELETE = handle
export const PATCH = handle
export const OPTIONS = handle
export const HEAD = handle
