import { createAuthPlugin } from "@better-auth-ui/core"
import { BellRing } from "lucide-react"
import { createElement } from "react"

import { AlertSettings } from "@/components/auth/alerts/alert-settings"

const label = createElement(
  "span",
  { className: "flex items-center gap-2" },
  createElement(BellRing, { "aria-hidden": true }),
  createElement("span", { className: "truncate" }, "Alerts")
)

/*
 * Settings tab where people choose where Scorci pings them. better-auth-ui
 * types settings views as its own fixed set; the router matches on the path
 * string, so "alerts" works at runtime.
 */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see note above
const ALERTS_VIEW = "alerts" as unknown as "account"
export const alertsPlugin = createAuthPlugin("scorci-alerts", () => ({
  id: "scorci-alerts",
  viewPaths: { settings: { [ALERTS_VIEW]: "alerts" } },
  settingsTabs: [{ view: ALERTS_VIEW, label, component: AlertSettings }],
}))
