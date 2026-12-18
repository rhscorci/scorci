import { readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { DemoRun } from "@/server/lib/demo"

// Where the live demo keeps its latest finished run. The demo engine writes it; /demo reads it
// so the page shows a real run in the HTML, even to readers that do not run JavaScript.
export const DEMO_LAST_FILE =
  process.env.DEMO_STATE_FILE || join(tmpdir(), "scorci-demo-last.json")

export function readLastDemo(): DemoRun | null {
  try {
    return JSON.parse(readFileSync(DEMO_LAST_FILE, "utf8")) as DemoRun
  } catch {
    return null
  }
}
