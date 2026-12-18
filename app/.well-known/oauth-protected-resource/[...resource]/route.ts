import { handleProtectedResourceMetadata } from "@/lib/auth-well-known.server"

export const GET = handleProtectedResourceMetadata
export const HEAD = handleProtectedResourceMetadata
