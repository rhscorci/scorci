import { treaty } from "@elysia/eden"
import type { app } from "@/server"
import { env } from "@/env"

export const api = treaty<typeof app>(env.NEXT_PUBLIC_APP_URL).api
