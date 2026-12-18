import "@/env.server"
import { replayRoutes, runRoutes } from "@/server/routes/runs"
import { steerRoutes } from "@/server/routes/steer"
import { workerRoutes } from "@/server/routes/workers"
import { holderRoutes } from "@/server/routes/holder"
import { Elysia } from "elysia"
import { auth } from "./auth"
import { isDisabledEmailCredentialRequest } from "./lib/email-credential"
import { alertRoutes } from "./routes/alerts"
import { billingRoutes } from "./routes/billing"
import { demoRoutes } from "./routes/demo"
import { desktopRoutes } from "./routes/desktop"
import { example } from "./routes/example/index"
import { fileRoutes } from "./routes/files"
import { vaultRoutes } from "./routes/vault"
import { handleMcpRequest } from "./routes/mcp"

const forwardAuth = ({ request }: { request: Request }) => {
  if (isDisabledEmailCredentialRequest(request.url)) {
    return new Response(
      JSON.stringify({
        code: "EMAIL_PASSWORD_DISABLED",
        message:
          "Email sign-up is closed. Sign in with X, or with an existing email account.",
      }),
      {
        status: 404,
        headers: { "content-type": "application/json" },
      }
    )
  }
  return auth.handler(request)
}

export const app = new Elysia({ prefix: "/api" })
  .all("/auth", { parse: "none" }, forwardAuth)
  .all("/auth/*", { parse: "none" }, forwardAuth)
  .all("/mcp", { parse: "none" }, ({ request }) => handleMcpRequest(request))
  .use(demoRoutes)
  .use(desktopRoutes)
  .use(alertRoutes)
  .use(fileRoutes)
  .use(vaultRoutes)
  .use(holderRoutes)
  .use(steerRoutes)
  .use(workerRoutes)
  .use(runRoutes)
  .use(replayRoutes)
  .use(billingRoutes)
  .use(example)
