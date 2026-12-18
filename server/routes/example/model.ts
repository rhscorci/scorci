import { t, type UnwrapModels } from "elysia"

export const Example = {
  Body: t.Object({ name: t.String() }),
}

export type Example = UnwrapModels<typeof Example>
