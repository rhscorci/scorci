import { Elysia } from "elysia"

import { getDemo, lastDemo, startDemo } from "@/server/lib/demo"

const clientIp = (request: Request) =>
  request.headers.get("x-real-ip") ||
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  "local"

// Public, no account: the fixed live demo on /demo.
export const demoRoutes = new Elysia({ prefix: "/demo" })
  .post("/run", ({ request, status }) => {
    const result = startDemo(clientIp(request))
    if (!result.ok) return status(429, result)
    return result
  })
  .get("/run/:id", ({ params, status }) => {
    const run = getDemo(params.id)
    if (!run)
      return status(404, {
        code: "DEMO_NOT_FOUND",
        message: "That run is gone. Start a new one.",
      })
    return run
  })
  .get("/last", () => ({ run: lastDemo() }))
