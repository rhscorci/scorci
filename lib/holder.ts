/** The $SCRC holder unlock, shared by the server and the settings card. */
export const HOLDER_PLAN = "personal" as const

/** The message a wallet signs to prove it belongs to this account. */
export function holderMessage(
  userId: string,
  issuedAt: string,
  nonce: string
): string {
  return [
    "Scorci: link this wallet to my account for the $SCRC holder unlock.",
    "",
    "This only proves I own the wallet. It sends no transaction and costs nothing.",
    "",
    `Account: ${userId}`,
    `Issued: ${issuedAt}`,
    `Nonce: ${nonce}`,
  ].join("\n")
}
