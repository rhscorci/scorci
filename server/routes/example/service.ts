import type * as ExampleModel from "./model"

export function example({ name }: ExampleModel.Example["Body"]) {
  return "Hello " + name
}
