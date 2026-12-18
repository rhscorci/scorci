import { MCP_PATH } from "@/lib/mcp-path"

export type McpSnippet = {
  filename: string
  code: string
}

export type McpClientGuide = {
  id: string
  lab: string
  name: string
  summary: string
  docsUrl: string
  steps: string[]
  snippets: McpSnippet[]
}

function jsonSnippet(filename: string, value: unknown): McpSnippet {
  return {
    filename,
    code: JSON.stringify(value, null, 2),
  }
}

export function mcpClientGuides(endpoint: string): McpClientGuide[] {
  return [
    {
      id: "claude-code",
      lab: "Anthropic",
      name: "Claude Code",
      summary:
        "Claude Code connects from your machine. A JSON entry with a url and no type is treated as a local stdio server, so set type to http.",
      docsUrl: "https://code.claude.com/docs/en/mcp",
      steps: [
        "Add the server, then open Claude Code and run /mcp. Choose the server and sign in. Leave the Authorization header unset so the OAuth flow can run.",
      ],
      snippets: [
        {
          filename: "terminal",
          code: `claude mcp add --transport http scorci ${endpoint}`,
        },
        jsonSnippet(".mcp.json", {
          mcpServers: {
            scorci: {
              type: "http",
              url: endpoint,
            },
          },
        }),
      ],
    },
    {
      id: "claude-desktop",
      lab: "Anthropic",
      name: "Claude Desktop",
      summary:
        "Remote connectors in Claude Desktop and claude.ai are opened by Anthropic's cloud, not by your laptop. The URL has to be public HTTPS on port 443. localhost will not connect.",
      docsUrl:
        "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
      steps: [
        "On a Pro or Max plan, open Customize, then Connectors. Choose Add, then Add custom connector.",
        "Name it scorci and paste the endpoint, including /mcp.",
        "When Claude shows the OAuth client choice, pick Use Claude's published identity. Do not add an API key or request header. Scorci does not issue a client id.",
        "On Team and Enterprise plans an owner adds the connector under Organization settings, Connectors, Add, Custom, Web. Members then connect it from Customize.",
      ],
      snippets: [
        {
          filename: "remote MCP server URL",
          code: endpoint,
        },
      ],
    },
    {
      id: "codex",
      lab: "OpenAI",
      name: "Codex CLI",
      summary:
        "Codex stores the server in config.toml and signs in with OAuth. The default auth mode is oauth, so you do not set a bearer token.",
      docsUrl: "https://learn.chatgpt.com/docs/extend/mcp",
      steps: [
        "Add the server, then run codex mcp login scorci and finish the browser sign-in.",
      ],
      snippets: [
        {
          filename: "terminal",
          code: `codex mcp add scorci --url ${endpoint}\ncodex mcp login scorci`,
        },
        {
          filename: "~/.codex/config.toml",
          code: `[mcp_servers.scorci]\nurl = "${endpoint}"\n`,
        },
      ],
    },
    {
      id: "chatgpt-desktop",
      lab: "OpenAI",
      name: "ChatGPT desktop",
      summary:
        "The ChatGPT desktop app, the Codex CLI, and the IDE extension share the same Codex config on one machine.",
      docsUrl: "https://learn.chatgpt.com/docs/extend/mcp",
      steps: [
        "Open Settings, then MCP servers. Choose Add server.",
        "Name it scorci, choose Streamable HTTP, and paste the endpoint.",
        "Save, choose Restart, then Authenticate when the server asks for OAuth.",
        "You can also add it with the Codex CLI. The desktop app reads the same file.",
      ],
      snippets: [
        {
          filename: "streamable HTTP URL",
          code: endpoint,
        },
      ],
    },
    {
      id: "chatgpt-web",
      lab: "OpenAI",
      name: "ChatGPT connectors",
      summary:
        "ChatGPT on the web does not read ~/.codex/config.toml. A custom connector is called from OpenAI's cloud, so the endpoint has to be public HTTPS.",
      docsUrl:
        "https://developers.openai.com/api/docs/guides/custom-mcp-server",
      steps: [
        "Open ChatGPT Plugins, choose the plus button, then Add custom MCP server.",
        "Enter a name and the endpoint. Choose OAuth. Leave the client id and secret empty so ChatGPT can identify itself.",
        "Create the plugin, then enable it in a conversation.",
      ],
      snippets: [
        {
          filename: "server URL",
          code: endpoint,
        },
      ],
    },
    {
      id: "gemini-cli",
      lab: "Google",
      name: "Gemini CLI",
      summary:
        "Gemini CLI discovers OAuth from the server. The default auth provider is dynamic_discovery. Do not set google_credentials for this endpoint.",
      docsUrl: "https://geminicli.com/docs/tools/mcp-server/",
      steps: [
        "Add the server with the CLI. On first use, the CLI opens a browser when the server returns 401.",
      ],
      snippets: [
        {
          filename: "terminal",
          code: `gemini mcp add --transport http scorci ${endpoint}`,
        },
        jsonSnippet("~/.gemini/settings.json", {
          mcpServers: {
            scorci: {
              httpUrl: endpoint,
            },
          },
        }),
      ],
    },
    {
      id: "cursor",
      lab: "Cursor",
      name: "Cursor editor and CLI",
      summary:
        "The editor and the agent CLI read the same mcp.json. A url entry is the streamable HTTP transport. Omit the auth object. That object is only for a client id the provider gives you, and Scorci does not.",
      docsUrl: "https://cursor.com/docs/mcp",
      steps: [
        "Save the file, then run agent mcp login scorci. In the editor, enable the server under Tools and MCP and complete the browser sign-in.",
      ],
      snippets: [
        jsonSnippet("~/.cursor/mcp.json", {
          mcpServers: {
            scorci: {
              url: endpoint,
            },
          },
        }),
        {
          filename: "terminal",
          code: "agent mcp login scorci",
        },
      ],
    },
    {
      id: "grok",
      lab: "xAI",
      name: "Grok",
      summary:
        "The grok CLI adds a remote HTTP server and opens a browser for OAuth on first use. Tokens stay in ~/.grok/mcp_credentials.json.",
      docsUrl: "https://docs.x.ai/build/features/mcp-servers",
      steps: ["Add the server. Do not pass an Authorization header."],
      snippets: [
        {
          filename: "terminal",
          code: `grok mcp add --transport http scorci ${endpoint}`,
        },
        {
          filename: "~/.grok/config.toml",
          code: `[mcp_servers.scorci]\nurl = "${endpoint}"\n`,
        },
      ],
    },
    {
      id: "hermes",
      lab: "Nous Research",
      name: "Hermes Agent",
      summary:
        "Hermes Agent stores a remote server in ~/.hermes/config.yaml. Set auth to oauth so it runs OAuth with PKCE and opens a browser. Do not put a bearer token in the file. When the server publishes a client identity document, Hermes uses that and does not ask for a client id.",
      docsUrl:
        "https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp",
      steps: [
        "Add the server, then run hermes mcp login scorci and approve the browser prompt. Hermes Desktop reads the same config.",
      ],
      snippets: [
        {
          filename: "terminal",
          code: `hermes mcp add --url ${endpoint} --auth oauth scorci\nhermes mcp login scorci`,
        },
        {
          filename: "~/.hermes/config.yaml",
          code: `mcp_servers:\n  scorci:\n    url: "${endpoint}"\n    auth: oauth\n`,
        },
      ],
    },
    {
      id: "vscode",
      lab: "GitHub",
      name: "VS Code and Copilot",
      summary:
        "The Copilot harness reads ~/.copilot/mcp-config.json, or $COPILOT_HOME/mcp-config.json when that variable is set. The older .vscode/mcp.json file belongs to the deprecated local harness.",
      docsUrl:
        "https://code.visualstudio.com/docs/agents/reference/mcp-configuration",
      steps: [
        "Save the file, start a Copilot session, and choose Authenticate when the server asks you to sign in. Do not put a bearer token in the file.",
      ],
      snippets: [
        jsonSnippet("~/.copilot/mcp-config.json", {
          mcpServers: {
            scorci: {
              type: "http",
              url: endpoint,
            },
          },
        }),
      ],
    },
    {
      id: "windsurf",
      lab: "Windsurf",
      name: "Windsurf",
      summary:
        "Cascade supports OAuth for a streamable HTTP server. The config file path depends on the build, so open it from the MCP menu instead of guessing the path.",
      docsUrl: "https://docs.devin.ai/windsurf/plugins/cascade/mcp",
      steps: [
        "In Cascade, open the MCP menu and choose Open MCP config file.",
        "Add the server with serverUrl. Do not set headers. Refresh the MCP list and sign in when asked.",
      ],
      snippets: [
        jsonSnippet("mcp_config.json", {
          mcpServers: {
            scorci: {
              serverUrl: endpoint,
            },
          },
        }),
      ],
    },
  ]
}

export function renderDocsMarkdown(endpoint: string): string {
  const guides = mcpClientGuides(endpoint)
  const sections = guides.map((guide) => {
    const steps = guide.steps.map((step) => `- ${step}`).join("\n")
    const snippets = guide.snippets
      .map(
        (snippet) =>
          `#### ${snippet.filename}\n\n\`\`\`\n${snippet.code}\n\`\`\``
      )
      .join("\n\n")
    return `## ${guide.name}\n\n${guide.summary}\n\nDocs: ${guide.docsUrl}\n\n${steps}\n\n${snippets}`
  })

  return `# Connect Scorci

The MCP endpoint for this deployment is \`${endpoint}\`.

Sign in with OAuth when the client asks. Do not paste an API key or Authorization header. Scorci publishes OAuth metadata at \`/.well-known/oauth-protected-resource\` and \`/.well-known/oauth-authorization-server\`.

Clients that connect from their own cloud (Claude Desktop connectors, ChatGPT on the web) need this URL on public HTTPS, port 443. A CLI on your machine can use the URL of the deployment you are signed in to.

${sections.join("\n\n")}
`
}

export function renderLlmsTxt(origin: string): string {
  const base = origin.endsWith("/") ? origin : `${origin}/`

  return `# Scorci

> A persistent cloud desktop for one person. An AI client drives it through one OAuth-protected MCP endpoint, and the same desktop is visible in the browser over VNC.

Each account has one Linux desktop that keeps files, cookies, and working state across pauses. The MCP server for this deployment is \`${origin}${MCP_PATH}\`. OAuth discovery stays at \`/.well-known/oauth-protected-resource\` and \`/.well-known/oauth-authorization-server\`.

Base URL: ${base}

## Steer, replay, fork

- Steer live: while the agent works, the owner sends notes (\`POST ${origin}/api/steer\` with \`{ text, worker? }\`). Each note is appended to the agent's next tool result; the agent answers with the \`steer_reply\` tool. Notes and answers stream to the dashboard as \`steer\` events.
- Replay and run reports: every call that changes the screen is stored as a step with a 960px frame. A run is one working session (it closes on pause, stop or 30 minutes without steps). The agent calls \`run_report\` for a summary (duration, steps, tools, sites, files, errors, takeovers, steer notes) and can share a public replay link. Owner API: \`GET ${origin}/api/runs\`, \`GET ${origin}/api/runs/{id}\`, frames at \`/api/runs/{id}/frames/{frameId}\`, \`PATCH\` to title or share; public replays at \`GET ${origin}/api/replay/{token}\`. Kept 3 days on Free, 14 on Personal, 30 on Team.
- Fork and parallel: \`desktop_fork\` copies the main desktop (files, sign-ins, open tabs) or a saved checkpoint into a worker desktop that runs alongside it. Pass \`worker\` (id, prefix or label) to desktop_browser, desktop_click, desktop_type, desktop_shell, desktop_file, desktop_ui, desktop_secret or desktop_screenshot to act on it; \`desktop_workers\` lists them and \`desktop_worker_stop\` ends one. Workers stop after 20 idle minutes or 60 minutes in total. Personal runs 3 at once, Team 5.

## Try it without an account

- [Live demo](demo): One button wakes a real desktop and runs a fixed agent script through the production runtime: shell command, Chrome opens example.com, page read, screenshot, a human takeover during which the agent's click is refused by the same gate MCP calls pass, hand back, pause. Each step shows its output and timing, the screenshot is the desktop's own display, and a run counter kept on the desktop's disk shows it persists between runs. JSON: \`POST ${origin}/api/demo/run\` starts or joins a run, \`GET ${origin}/api/demo/run/{id}\` polls it, \`GET ${origin}/api/demo/last\` returns the latest run.

## Docs

- [Connect an MCP client](docs.md): Install steps for Claude Code, Claude Desktop, Codex, ChatGPT, Gemini CLI, Cursor, Grok, Hermes Agent, VS Code, and Windsurf.

## Policies

- [Privacy](legal/privacy): Account data, isolated desktops, and audit logs.
- [Terms](legal/terms): Accounts, MCP access, and billing.
- [Disclaimer](legal/disclaimer): Agent actions, third-party sites, and snapshots.
`
}
