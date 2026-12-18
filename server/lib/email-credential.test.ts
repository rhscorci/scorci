import assert from "node:assert/strict"
import test from "node:test"

import type * as EmailCredentialModule from "./email-credential"

const { isDisabledEmailCredentialRequest } = (await import(
  new URL("./email-credential.ts", import.meta.url).href
)) as typeof EmailCredentialModule

test("email sign-in and sign-up are open, mail-dependent flows stay closed", () => {
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/sign-in/email"
    ),
    false
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/sign-up/email"
    ),
    false
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/request-password-reset"
    ),
    true
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/send-verification-email"
    ),
    true
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/verify-email"
    ),
    true
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/reset-password/token"
    ),
    true
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/sign-in/social"
    ),
    false
  )
  assert.equal(
    isDisabledEmailCredentialRequest(
      "https://scorci.cloud/api/auth/callback/twitter"
    ),
    false
  )
})
