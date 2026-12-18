import { cleanEnv, str, url } from "envalid"

export const env = cleanEnv(
  {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  {
    NODE_ENV: str({
      choices: ["development", "production"],
      default: "development",
    }),
    NEXT_PUBLIC_APP_URL: url(),
  }
)
