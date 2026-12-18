# scorci-cli

**Let agents work. Keep control.**

A persistent cloud desktop for your AI agents. Scorci gives an agent a Linux desktop of its own (browser, terminal, disk) behind one MCP address. You watch it live and take over when a step needs a person.

```sh
npx scorci-cli
```

Run it with no arguments to pick a client from a list. Scorci shows which clients are installed and which are already connected.

## Commands

| Command                              | What it does                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `npx scorci-cli`                     | Pick a client with the arrow keys and connect it                                                           |
| `npx scorci-cli connect <client>`    | Adds Scorci to that client (runs its own `mcp add`, or writes its config file). Add `--dry-run` to preview |
| `npx scorci-cli disconnect <client>` | Removes it again                                                                                           |
| `npx scorci-cli doctor`              | Checks the service and shows every client: installed, connected, or not found                              |
| `npx scorci-cli config <client>`     | Prints the config only and changes nothing                                                                 |
| `npx scorci-cli url`                 | Prints the MCP address                                                                                     |
| `npx scorci-cli status`              | Checks that the service answers                                                                            |
| `npx scorci-cli open`                | Opens your desktop in the browser                                                                          |
| `npx scorci-cli clients`             | Lists supported clients                                                                                    |

Clients: `claude-code`, `codex`, `gemini`, `grok`, `cursor`, `copilot`, `windsurf`, `claude-desktop`, `chatgpt`.

Sign-in is OAuth in your client. No API key goes in a file. When a JSON config already exists, the old file is kept as `.bak`.

MCP address: `https://scorci.cloud/mcp`. Set `SCORCI_URL` to point at another deployment.

- Site: https://scorci.cloud
- X: https://x.com/scorci_rh
