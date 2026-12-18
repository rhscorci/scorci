import { Pool } from "pg"

import { scrubAuditSummary } from "../server/lib/audit-summary"

const apply = process.argv.includes("--apply")
const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  console.error("DATABASE_URL is required")
  process.exit(1)
}

const pool = new Pool({ connectionString: databaseUrl })

const rows = await pool.query<{
  id: string
  tool: string
  summary: string
}>("select id, tool, summary from desktop_audit_log")

let changed = 0
for (const row of rows.rows) {
  const next = scrubAuditSummary(row.tool, row.summary)
  if (next === null || next === row.summary) continue
  changed += 1
  if (apply) {
    await pool.query(
      "update desktop_audit_log set summary = $1 where id = $2",
      [next, row.id]
    )
  }
}

console.log(
  apply
    ? `updated ${changed} desktop_audit_log rows`
    : `dry-run: ${changed} desktop_audit_log rows would change (pass --apply to write)`
)

await pool.end()
