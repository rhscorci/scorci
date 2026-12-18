/** Official accounts. Leave a value empty and it is not shown anywhere. */
export const CONTACT_EMAIL: string = ""
export const X_HANDLE: string = "scorci_"
export const DEV_X_HANDLE: string = ""
export const GITHUB_REPO_URL: string = "https://github.com/rhscorci/scorci"
export const NPM_PACKAGE_URL: string =
  "https://www.npmjs.com/package/scorci-cli"

type ConnectLink = {
  label: string
  href: string
  display: string
  external: boolean
}

function xAccount(label: string, handle: string): ConnectLink {
  const hostPath = `x.com/${handle}`
  return {
    label,
    href: `https://${hostPath}`,
    display: `@${handle}`,
    external: true,
  }
}

export const CONNECT_LINKS: readonly ConnectLink[] = [
  ...(X_HANDLE ? [xAccount("X", X_HANDLE)] : []),
  ...(DEV_X_HANDLE ? [xAccount("X (dev)", DEV_X_HANDLE)] : []),
  ...(GITHUB_REPO_URL
    ? [
        {
          label: "GitHub",
          href: GITHUB_REPO_URL,
          display: GITHUB_REPO_URL.replace(/^https:\/\//, ""),
          external: true,
        },
      ]
    : []),
  ...(NPM_PACKAGE_URL
    ? [
        {
          label: "npm",
          href: NPM_PACKAGE_URL,
          display: "npx scorci-cli",
          external: true,
        },
      ]
    : []),
  ...(CONTACT_EMAIL
    ? [
        {
          label: "Email",
          href: `mailto:${CONTACT_EMAIL}`,
          display: CONTACT_EMAIL,
          external: false,
        },
      ]
    : []),
]
