import { createAuthPlugin } from "@better-auth-ui/core"
import { Lock } from "lucide-react"
import { createElement } from "react"

import { VaultSettings } from "@/components/auth/vault/vault-settings"

const label = createElement(
  "span",
  { className: "flex items-center gap-2" },
  createElement(Lock, { "aria-hidden": true }),
  createElement("span", { className: "truncate" }, "Vault")
)

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- custom view; better-auth-ui matches on the path string (see alerts-plugin)
const VAULT_VIEW = "vault" as unknown as "account"

/** Settings tab for logins and 2FA keys the agent can fill without seeing them. */
export const vaultPlugin = createAuthPlugin("scorci-vault", () => ({
  id: "scorci-vault",
  viewPaths: { settings: { [VAULT_VIEW]: "vault" } },
  settingsTabs: [{ view: VAULT_VIEW, label, component: VaultSettings }],
}))
