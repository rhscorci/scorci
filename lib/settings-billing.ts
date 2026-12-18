/** Paid plans (Personal, Team). Off while every account runs on the free plan; plan buttons read "Coming soon". */
export const PAID_PLANS_LIVE = false

/** User settings billing. Off until the billing feature ships. */
export const SETTINGS_BILLING_ENABLED = false

export const settingsBillingPath = SETTINGS_BILLING_ENABLED
  ? "/settings/billing"
  : "/settings/account"
