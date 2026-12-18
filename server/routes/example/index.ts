import { Elysia } from "elysia"
import { example as exampleService } from "./service"
import * as ExampleModel from "./model"

export const example = new Elysia({ prefix: "/example" }).post(
  "/",
  {
    body: ExampleModel.Example.Body,
  },
  ({ body }) => exampleService(body)
)
