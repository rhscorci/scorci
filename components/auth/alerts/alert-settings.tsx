"use client"

import { usDateTime } from "@/lib/us-time"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BellRing, Send, Trash2 } from "lucide-react"
import { useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/eden"
import { cn } from "cn"

type Kind = "telegram" | "slack" | "discord" | "webhook"
type Event = "help_requested" | "desktop_stopped" | "quota_reached"

const KINDS: { id: Kind; name: string; hint: string }[] = [
  { id: "telegram", name: "Telegram", hint: "A message from your own bot, on your phone." },
  { id: "slack", name: "Slack", hint: "A post in a channel through an incoming webhook." },
  { id: "discord", name: "Discord", hint: "A post in a channel through a server webhook." },
  { id: "webhook", name: "Webhook", hint: "A signed POST to your own URL (n8n, Zapier, your agent)." },
]

const EVENTS: { id: Event; name: string; note: string }[] = [
  { id: "help_requested", name: "Your agent needs you", note: "Login, sign-in code, captcha or passkey" },
  { id: "desktop_stopped", name: "Desktop stopped unexpectedly", note: "Files are kept; you restart it" },
  { id: "quota_reached", name: "Daily limit reached", note: "At most once a day" },
]

type Channel = {
  id: string
  kind: Kind
  label: string
  display: string
  events: Event[]
  enabled: boolean
  lastStatus: string | null
  lastError: string | null
  lastSentAt: string | null
}

const QUERY_KEY = ["alert-channels"]

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "value" in error) {
    const value = (error as { value: unknown }).value
    if (value && typeof value === "object" && "message" in value) {
      return String((value as { message: unknown }).message)
    }
  }
  return "Something went wrong. Try again."
}

function when(iso: string | null): string {
  if (!iso) return "never"
  return usDateTime(iso)
}

export function AlertSettings() {
  const qc = useQueryClient()
  const channels = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const res = await api.alerts.channels.get()
      if (res.error) throw res.error
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the route returns Channel[]; Eden merges it with /:id
      return res.data as unknown as Channel[]
    },
  })
  const refresh = () => qc.invalidateQueries({ queryKey: QUERY_KEY })

  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null)

  const update = useMutation({
    mutationFn: async (input: { id: string; enabled?: boolean; events?: Event[] }) => {
      const { id, ...body } = input
      const res = await api.alerts.channels({ id }).patch(body)
      if (res.error) throw res.error
      return res.data
    },
    onSuccess: refresh,
    onError: (e) => setNotice({ tone: "err", text: errorMessage(e) }),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.alerts.channels({ id }).delete()
      if (res.error) throw res.error
      return res.data
    },
    onSuccess: () => {
      setNotice({ tone: "ok", text: "Channel removed." })
      void refresh()
    },
    onError: (e) => setNotice({ tone: "err", text: errorMessage(e) }),
  })
  const test = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.alerts.channels({ id }).test.post()
      if (res.error) throw res.error
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the route returns one Channel
      return res.data as unknown as Channel
    },
    onSuccess: (c) => {
      setNotice({ tone: "ok", text: `Test alert sent to ${c.label}. Check it arrived.` })
      void refresh()
    },
    onError: (e) => {
      setNotice({ tone: "err", text: errorMessage(e) })
      void refresh()
    },
  })

  const list = channels.data ?? []

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BellRing className="size-4" aria-hidden />
            Alerts
          </CardTitle>
          <CardDescription>
            Get pinged when your agent stops at a login, a sign-in code or a captcha, so it never waits
            for hours. Alerts only say what is needed and on which site, with a link to your desktop.
            Codes are always entered on your desktop, never in a reply.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {notice ? (
            <p
              role="status"
              className={cn(
                "rounded-md px-3 py-2 text-sm",
                notice.tone === "ok" ? "bg-[var(--bg-chrome)] text-[var(--fg-ink)]" : "bg-red-50 text-red-700"
              )}
            >
              {notice.text}
            </p>
          ) : null}
          {channels.isPending ? (
            <div className="flex items-center gap-2 text-sm text-[var(--fg-muted)]">
              <Spinner /> Loading channels
            </div>
          ) : list.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">
              No channels yet. Add one below and send a test alert.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {list.map((c) => (
                <li key={c.id} className="rounded-lg border border-[var(--border-subtle)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{c.label}</span>
                        <Badge variant="secondary">{KINDS.find((k) => k.id === c.kind)?.name}</Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-[var(--fg-muted)]">
                        {c.display} · last alert {when(c.lastSentAt)}
                        {c.lastStatus === "failed" && c.lastError ? (
                          <span className="text-red-700"> · failed: {c.lastError}</span>
                        ) : null}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={c.enabled}
                        onCheckedChange={(enabled) => update.mutate({ id: c.id, enabled })}
                        aria-label={`Send alerts to ${c.label}`}
                      />
                      {c.enabled ? "On" : "Off"}
                    </label>
                  </div>
                  <fieldset className="mt-3 flex flex-col gap-2">
                    <legend className="sr-only">Alerts sent to {c.label}</legend>
                    {EVENTS.map((ev) => {
                      const checked = c.events.includes(ev.id)
                      return (
                        <label key={ev.id} className="flex items-start gap-2 text-sm">
                          <Checkbox
                            checked={checked}
                            disabled={checked && c.events.length === 1}
                            onCheckedChange={(next) =>
                              update.mutate({
                                id: c.id,
                                events: next ? [...c.events, ev.id] : c.events.filter((e) => e !== ev.id),
                              })
                            }
                          />
                          <span>
                            {ev.name}
                            <span className="text-[var(--fg-muted)]"> · {ev.note}</span>
                          </span>
                        </label>
                      )
                    })}
                  </fieldset>
                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={test.isPending}
                      onClick={() => test.mutate(c.id)}
                    >
                      <Send aria-hidden /> Send test alert
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(c.id)}
                    >
                      <Trash2 aria-hidden /> Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {list.length < 5 ? (
        <AddChannel
          onAdded={(label) => {
            setNotice({ tone: "ok", text: `${label} added. Send a test alert to check it.` })
            void refresh()
          }}
        />
      ) : null}
    </div>
  )
}

function AddChannel({ onAdded }: { onAdded: (label: string) => void }) {
  const [kind, setKind] = useState<Kind>("telegram")
  const [form, setForm] = useState({ label: "", url: "", botToken: "", chatId: "", signingSecret: "" })
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  const add = useMutation({
    mutationFn: async () => {
      const body =
        kind === "telegram"
          ? { kind, label: form.label, botToken: form.botToken, chatId: form.chatId }
          : kind === "webhook"
            ? { kind, label: form.label, url: form.url, signingSecret: form.signingSecret }
            : { kind, label: form.label, url: form.url }
      const res = await api.alerts.channels.post(body)
      if (res.error) throw res.error
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the route returns one Channel
      return res.data as unknown as Channel
    },
    onSuccess: (c) => {
      setForm({ label: "", url: "", botToken: "", chatId: "", signingSecret: "" })
      setError(null)
      onAdded(c.label)
    },
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    add.mutate()
  }

  function generateSecret() {
    const bytes = crypto.getRandomValues(new Uint8Array(24))
    const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
    setForm((f) => ({ ...f, signingSecret: secret }))
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a channel</CardTitle>
        <CardDescription>Up to 5 channels. Tokens and URLs are encrypted and never shown again.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div role="radiogroup" aria-label="Channel type" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={kind === k.id}
                onClick={() => {
                  setKind(k.id)
                  setError(null)
                }}
                className={cn(
                  "min-h-11 rounded-md border px-3 text-sm transition-colors",
                  kind === k.id
                    ? "border-[var(--red)] bg-[var(--red)] text-[var(--on-red)]"
                    : "border-[var(--border-subtle)] hover:bg-[var(--bg-chrome)]"
                )}
              >
                {k.name}
              </button>
            ))}
          </div>
          <p className="text-sm text-[var(--fg-muted)]">{KINDS.find((k) => k.id === kind)?.hint}</p>

          <Field>
            <FieldLabel htmlFor="alert-label">Name (optional)</FieldLabel>
            <Input id="alert-label" value={form.label} onChange={set("label")} maxLength={40} placeholder="My phone" />
          </Field>

          {kind === "telegram" ? (
            <>
              <Field>
                <FieldLabel htmlFor="alert-bot">Bot token</FieldLabel>
                <Input id="alert-bot" value={form.botToken} onChange={set("botToken")} autoComplete="off" spellCheck={false} placeholder="123456789:AA…" />
                <FieldDescription>Create a bot with @BotFather and paste the token it gives you.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="alert-chat">Chat ID</FieldLabel>
                <Input id="alert-chat" value={form.chatId} onChange={set("chatId")} inputMode="numeric" placeholder="123456789" />
                <FieldDescription>
                  Send any message to your bot first, then get your ID from @userinfobot. Group IDs start with -100.
                </FieldDescription>
              </Field>
            </>
          ) : (
            <Field>
              <FieldLabel htmlFor="alert-url">
                {kind === "slack" ? "Slack webhook URL" : kind === "discord" ? "Discord webhook URL" : "Webhook URL"}
              </FieldLabel>
              <Input
                id="alert-url"
                value={form.url}
                onChange={set("url")}
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  kind === "slack"
                    ? "https://hooks.slack.com/services/…"
                    : kind === "discord"
                      ? "https://discord.com/api/webhooks/…"
                      : "https://your-server.example/scorci"
                }
              />
              {kind === "webhook" ? (
                <FieldDescription>Must be https and publicly reachable. We POST JSON with the event, site host and a link.</FieldDescription>
              ) : null}
            </Field>
          )}

          {kind === "webhook" ? (
            <Field>
              <FieldLabel htmlFor="alert-secret">Signing secret</FieldLabel>
              <div className="flex gap-2">
                <Input id="alert-secret" value={form.signingSecret} onChange={set("signingSecret")} autoComplete="off" spellCheck={false} placeholder="At least 16 characters" />
                <Button type="button" variant="outline" onClick={generateSecret}>
                  Generate
                </Button>
              </div>
              <FieldDescription>
                Save it on your server before adding. Each request carries x-scorci-signature: sha256=HMAC(secret,
                &quot;timestamp.body&quot;) and x-scorci-timestamp.
              </FieldDescription>
            </Field>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? <Spinner /> : null}
              Add channel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
