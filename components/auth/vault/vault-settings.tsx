"use client"

import { usDateTime } from "@/lib/us-time"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { KeyRound, Lock, Trash2 } from "lucide-react"
import { useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/eden"
import { cn } from "cn"

type Kind = "login" | "totp" | "text"
type Secret = {
  id: string
  name: string
  kind: Kind
  hosts: string[]
  hint: string | null
  useCount: number
  lastUsedAt: string | null
  lastUsedHost: string | null
}

const KINDS: { id: Kind; name: string; hint: string }[] = [
  { id: "login", name: "Login", hint: "Username and password. The agent fills them into a sign-in form." },
  { id: "totp", name: "2FA code", hint: "The authenticator setup key. The agent fills the current 6-digit code." },
  { id: "text", name: "Text", hint: "An API key or any value the agent pastes into a field." },
]

const KEY = ["vault-secrets"]

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "value" in error) {
    const value = (error as { value: unknown }).value
    if (value && typeof value === "object" && "message" in value) return String((value as { message: unknown }).message)
  }
  return "Something went wrong. Try again."
}

function splitHosts(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((h) => h.trim())
    .filter(Boolean)
}

function usage(s: Secret): string {
  if (!s.lastUsedAt) return "Not used yet"
  const when = usDateTime(s.lastUsedAt)
  return `Used ${s.useCount} time${s.useCount === 1 ? "" : "s"}, last on ${s.lastUsedHost ?? "a site"} at ${when}`
}

export function VaultSettings() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: KEY })
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null)

  const secrets = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const res = await api.vault.secrets.get()
      if (res.error) throw res.error
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- route returns Secret[]; Eden merges it with /:id
      return res.data as unknown as Secret[]
    },
  })

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.vault.secrets({ id }).delete()
      if (res.error) throw res.error
    },
    onSuccess: () => {
      setNotice({ tone: "ok", text: "Secret deleted. The agent can no longer use it." })
      void refresh()
    },
    onError: (e) => setNotice({ tone: "err", text: errorMessage(e) }),
  })

  const list = secrets.data ?? []

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="size-4" aria-hidden />
            Vault
          </CardTitle>
          <CardDescription>
            Save logins and 2FA keys so your agent can sign in by itself. It only ever sees the name. The server fills
            the value into the page, only on the sites you list, and hides it from everything the agent reads back.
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
          {secrets.isPending ? (
            <div className="flex items-center gap-2 text-sm text-[var(--fg-muted)]">
              <Spinner /> Loading vault
            </div>
          ) : list.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">
              Nothing saved yet. Until you add one, your agent asks you to sign in for it.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {list.map((s) => (
                <SecretRow
                  key={s.id}
                  secret={s}
                  deleting={remove.isPending}
                  onDelete={() => remove.mutate(s.id)}
                  onSaved={(text) => {
                    setNotice({ tone: "ok", text })
                    void refresh()
                  }}
                  onError={(text) => setNotice({ tone: "err", text })}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <AddSecret
        onAdded={(name) => {
          setNotice({ tone: "ok", text: `${name} saved. Your agent can use it with desktop_secret.` })
          void refresh()
        }}
      />
    </div>
  )
}

function SecretRow({
  secret,
  deleting,
  onDelete,
  onSaved,
  onError,
}: {
  secret: Secret
  deleting: boolean
  onDelete: () => void
  onSaved: (text: string) => void
  onError: (text: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [hosts, setHosts] = useState(secret.hosts.join(", "))
  const [fresh, setFresh] = useState("")

  const save = useMutation({
    mutationFn: async () => {
      const body: { hosts: string[]; password?: string; totp?: string; value?: string } = { hosts: splitHosts(hosts) }
      if (fresh) {
        if (secret.kind === "login") body.password = fresh
        if (secret.kind === "totp") body.totp = fresh
        if (secret.kind === "text") body.value = fresh
      }
      const res = await api.vault.secrets({ id: secret.id }).patch(body)
      if (res.error) throw res.error
    },
    onSuccess: () => {
      setEditing(false)
      setFresh("")
      onSaved(`${secret.name} updated.`)
    },
    onError: (e) => onError(errorMessage(e)),
  })

  return (
    <li className="rounded-lg border border-[var(--border-subtle)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <KeyRound className="size-3.5 text-[var(--fg-muted)]" aria-hidden />
            <span className="font-mono text-sm font-medium">{secret.name}</span>
            <Badge variant="secondary">{KINDS.find((k) => k.id === secret.kind)?.name}</Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            {secret.hint && secret.kind === "login" ? `${secret.hint} · ` : ""}
            Sites: {secret.hosts.join(", ")}
          </p>
          <p className="text-sm text-[var(--fg-muted)]">{usage(secret)}</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing((v) => !v)}>
            {editing ? "Cancel" : "Edit"}
          </Button>
          {confirming ? (
            <Button type="button" variant="destructive" size="sm" disabled={deleting} onClick={onDelete}>
              Confirm delete
            </Button>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)} aria-label={`Delete ${secret.name}`}>
              <Trash2 aria-hidden /> Delete
            </Button>
          )}
        </div>
      </div>
      {editing ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <Field>
            <FieldLabel htmlFor={`hosts-${secret.id}`}>Allowed sites</FieldLabel>
            <Input id={`hosts-${secret.id}`} value={hosts} onChange={(e) => setHosts(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`fresh-${secret.id}`}>
              {secret.kind === "login" ? "New password" : secret.kind === "totp" ? "New setup key" : "New value"} (leave
              empty to keep)
            </FieldLabel>
            <Input
              id={`fresh-${secret.id}`}
              type="password"
              autoComplete="new-password"
              value={fresh}
              onChange={(e) => setFresh(e.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" size="sm" disabled={save.isPending}>
              {save.isPending ? <Spinner /> : null}
              Save changes
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  )
}

function AddSecret({ onAdded }: { onAdded: (name: string) => void }) {
  const [kind, setKind] = useState<Kind>("login")
  const [form, setForm] = useState({ name: "", hosts: "", username: "", password: "", totp: "", value: "" })
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const add = useMutation({
    mutationFn: async () => {
      const base = { name: form.name, kind, hosts: splitHosts(form.hosts) }
      const body =
        kind === "login"
          ? { ...base, username: form.username, password: form.password }
          : kind === "totp"
            ? { ...base, totp: form.totp }
            : { ...base, value: form.value }
      const res = await api.vault.secrets.post(body)
      if (res.error) throw res.error
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- route returns one Secret
      return res.data as unknown as Secret
    },
    onSuccess: (s) => {
      setForm({ name: "", hosts: "", username: "", password: "", totp: "", value: "" })
      setError(null)
      onAdded(s.name)
    },
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    add.mutate()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a secret</CardTitle>
        <CardDescription>Values are encrypted on save and never shown again, not even to you.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div role="radiogroup" aria-label="Secret type" className="grid grid-cols-3 gap-2">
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="secret-name">Name</FieldLabel>
              <Input id="secret-name" value={form.name} onChange={set("name")} placeholder="GITHUB" maxLength={48} autoComplete="off" />
              <FieldDescription>What your agent asks for.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="secret-hosts">Allowed sites</FieldLabel>
              <Input id="secret-hosts" value={form.hosts} onChange={set("hosts")} placeholder="github.com" autoComplete="off" />
              <FieldDescription>Subdomains count. Separate several with commas.</FieldDescription>
            </Field>
          </div>

          {kind === "login" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="secret-user">Username or email</FieldLabel>
                <Input id="secret-user" value={form.username} onChange={set("username")} autoComplete="off" />
              </Field>
              <Field>
                <FieldLabel htmlFor="secret-pass">Password</FieldLabel>
                <Input id="secret-pass" type="password" value={form.password} onChange={set("password")} autoComplete="new-password" />
              </Field>
            </div>
          ) : kind === "totp" ? (
            <Field>
              <FieldLabel htmlFor="secret-totp">Setup key or otpauth:// link</FieldLabel>
              <Input id="secret-totp" type="password" value={form.totp} onChange={set("totp")} autoComplete="off" spellCheck={false} />
              <FieldDescription>
                When a site shows its 2FA QR code, choose &quot;can&apos;t scan?&quot; to see the key. Your phone app keeps working too.
              </FieldDescription>
            </Field>
          ) : (
            <Field>
              <FieldLabel htmlFor="secret-value">Value</FieldLabel>
              <Input id="secret-value" type="password" value={form.value} onChange={set("value")} autoComplete="off" spellCheck={false} />
            </Field>
          )}

          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? <Spinner /> : null}
              Save secret
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
