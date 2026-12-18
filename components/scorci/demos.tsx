"use client"

import { useEffect, useRef, useState } from "react"

/** Starts (and restarts) a looping timeline only while the element is on screen. */
function useLoop(length: number, stepMs: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(length - 1)
      return
    }
    let timer = 0
    const io = new IntersectionObserver(([e]) => {
      window.clearInterval(timer)
      if (!e.isIntersecting) return
      timer = window.setInterval(() => setStep((s) => (s + 1) % length), stepMs)
    })
    io.observe(el)
    return () => {
      io.disconnect()
      window.clearInterval(timer)
    }
  }, [length, stepMs])
  return { ref, step }
}

/* ── Steer: a note goes in while the agent works, the agent answers and changes course ── */

const STEER: { who: "agent" | "you" | "sys"; text: string }[] = [
  { who: "agent", text: "browser open shop.example.com" },
  { who: "agent", text: "type “running shoes” in search" },
  { who: "you", text: "Use the category menu on the left, not search." },
  { who: "sys", text: "note delivered with the next step" },
  { who: "agent", text: "steer_reply · Got it, switching to the menu." },
  { who: "agent", text: "click “Shoes” › “Running”" },
]

export function SteerDemo() {
  const { ref, step } = useLoop(STEER.length + 3, 1100)
  const shown = Math.min(step + 1, STEER.length)
  return (
    <div
      ref={ref}
      className="ks-demo ks-steer"
      aria-label="Example: a note sent to the agent mid-task"
    >
      <ol>
        {STEER.slice(0, shown).map((line, i) => (
          <li key={i} className={`is-${line.who}`}>
            <span className="who">
              {line.who === "you" ? "You" : line.who === "sys" ? "" : "Agent"}
            </span>
            <span className="txt">{line.text}</span>
          </li>
        ))}
      </ol>
      <div className="ks-steer-input" aria-hidden>
        <span>
          {shown === 2
            ? "Use the category menu on the left…"
            : "Send the agent a note"}
        </span>
        <i />
      </div>
    </div>
  )
}

/* ── Replay: every step kept with what the screen looked like ── */

const STEPS = [
  { tool: "desktop_browser", what: "open example.com", page: 0 },
  { tool: "desktop_click", what: "Sign in", page: 1 },
  { tool: "desktop_secret", what: "fill login from vault", page: 1 },
  { tool: "request_human", what: "2FA code needed", page: 2 },
  { tool: "desktop_browser", what: "open /orders", page: 3 },
  { tool: "desktop_file", what: "write orders.csv", page: 4 },
  { tool: "run_report", what: "6 steps, 1 handoff, 2m 14s", page: 4 },
]

export function ReplayDemo() {
  const { ref, step } = useLoop(STEPS.length, 1300)
  const s = STEPS[step]
  return (
    <div
      ref={ref}
      className="ks-demo ks-replay"
      aria-label="Example: a run played back step by step"
    >
      <div className="ks-frame" data-page={s.page}>
        <div className="bar">
          <i />
          <i />
          <i />
          <span>
            {
              [
                "example.com",
                "example.com/login",
                "example.com/verify",
                "example.com/orders",
                "~/orders.csv",
              ][s.page]
            }
          </span>
        </div>
        <div className="body">
          <b />
          <p />
          <p />
          <p className="short" />
          {s.page === 1 || s.page === 2 ? <em className="field" /> : null}
          {s.page === 2 ? <em className="field code" /> : null}
          {s.page >= 3 ? (
            <div className="rows">
              {Array.from({ length: 4 }, (_, i) => (
                <span key={i} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="ks-scrub">
        <div className="track">
          {STEPS.map((_, i) => (
            <span key={i} className={i <= step ? "on" : ""} />
          ))}
          <em style={{ left: `${(step / (STEPS.length - 1)) * 100}%` }} />
        </div>
        <div className="cap">
          <span>Step {step + 1}</span>
          <code>{s.tool}</code>
          <span>{s.what}</span>
        </div>
      </div>
    </div>
  )
}

/* ── Fork: one desktop copied into workers that run side by side ── */

const WORKERS = [
  { label: "prices-eu", speed: 1 },
  { label: "prices-us", speed: 0.72 },
  { label: "prices-asia", speed: 0.86 },
]

export function ForkDemo() {
  const { ref, step } = useLoop(9, 700)
  const forked = step >= 2
  return (
    <div
      ref={ref}
      className="ks-demo ks-fork"
      aria-label="Example: the desktop forked into three workers"
    >
      <svg viewBox="0 0 320 190" aria-hidden>
        {WORKERS.map((_, i) => (
          <path
            key={i}
            d={`M 92 95 C 140 95, 150 ${35 + i * 60}, 196 ${35 + i * 60}`}
            className={forked ? "on" : ""}
            style={{ transitionDelay: `${i * 120}ms` }}
          />
        ))}
      </svg>
      <div className="main-box">
        <span>main</span>
        <small>{forked ? "keeps working" : "desktop_fork ×3"}</small>
      </div>
      {WORKERS.map((w, i) => {
        const p = forked
          ? Math.min(1, ((step - 2) / 6) * (1 / w.speed) * 0.9)
          : 0
        return (
          <div
            key={w.label}
            className={`worker ${forked ? "on" : ""}`}
            style={{
              top: `${6 + i * 31.5}%`,
              transitionDelay: `${180 + i * 120}ms`,
            }}
          >
            <span>{w.label}</span>
            <i>
              <b style={{ width: `${p * 100}%` }} />
            </i>
          </div>
        )
      })}
    </div>
  )
}

/* ── Copy the MCP address ── */

export function CopyAddress({ value }: { value: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="ks-address"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true)
          window.setTimeout(() => setDone(false), 1600)
        })
      }}
    >
      <code>{value}</code>
      <span>{done ? "Copied" : "Copy"}</span>
    </button>
  )
}

/* ── Works with: a channel dial; the needle picks an app and the line below shows its setup ── */

export type StripApp = { name: string; id: string; icon?: string }

export function ClientStrip({ apps }: { apps: StripApp[] }) {
  const [active, setActive] = useState(0)
  const [held, setHeld] = useState(false)
  const [copied, setCopied] = useState(false)
  const [needle, setNeedle] = useState<{ x: number; w: number } | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  // the needle sits under the picked app
  useEffect(() => {
    const place = () => {
      const el = items.current[active]
      const box = row.current
      if (!el || !box) return
      const r = el.getBoundingClientRect()
      const b = box.getBoundingClientRect()
      const x = r.left - b.left + box.scrollLeft + r.width / 2
      setNeedle({ x, w: r.width })
      // on narrow screens the row scrolls: keep the picked app in view
      if (box.scrollWidth > box.clientWidth) {
        box.scrollTo({
          left: Math.max(0, x - box.clientWidth / 2),
          behavior: "smooth",
        })
      }
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [active])

  // tune through the apps on its own until someone points at one
  useEffect(() => {
    if (held || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return
    const t = window.setTimeout(
      () => setActive((a) => (a + 1) % apps.length),
      2800
    )
    return () => window.clearTimeout(t)
  }, [active, held, apps.length])

  const app = apps[active]
  const cmd = `npx scorci-cli connect ${app.id}`

  return (
    <section
      className="ks-dial"
      aria-label="Works with these AI apps"
      onMouseLeave={() => setHeld(false)}
    >
      <div className="ks-dial-label">
        <span>Works with</span>
        <small>{apps.length} AI apps, one command</small>
      </div>
      <div className="ks-dial-band">
        <div
          className="ks-dial-row"
          ref={row}
          role="tablist"
          aria-label="Choose an app"
        >
          {apps.map((a, i) => (
            <button
              key={a.id}
              ref={(el) => {
                items.current[i] = el
              }}
              type="button"
              role="tab"
              aria-selected={i === active}
              className={`ks-dial-app${i === active ? " is-on" : ""}`}
              onMouseEnter={() => {
                setHeld(true)
                setActive(i)
              }}
              onFocus={() => {
                setHeld(true)
                setActive(i)
              }}
              onClick={() => {
                setHeld(true)
                setActive(i)
              }}
            >
              {a.name}
            </button>
          ))}
          <span className="ks-dial-scale" aria-hidden />
          {needle ? (
            <span
              className="ks-dial-needle"
              aria-hidden
              style={{ transform: `translateX(${needle.x}px)` }}
            >
              <i />
            </span>
          ) : null}
        </div>
        <div className="ks-dial-cmd">
          <code aria-live="polite">
            <span className="p">$</span> npx scorci-cli connect{" "}
            <b key={app.id}>{app.id}</b>
          </code>
          <button
            type="button"
            className="ks-dial-copy"
            onClick={() => {
              void navigator.clipboard?.writeText(cmd).then(() => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1600)
              })
            }}
          >
            {copied ? "Copied" : "Copy"}
            <span className="ks-dial-copy-for"> for {app.name}</span>
          </button>
        </div>
      </div>
    </section>
  )
}

/* ── Connect: three frames of one short film, played in turn ── */

const CONNECT_MS = 4200

export function ConnectReel({ mcp }: { mcp: string }) {
  const [active, setActive] = useState(0)
  const [held, setHeld] = useState(false)
  const [seen, setSeen] = useState(false)
  const box = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), {
      threshold: 0.3,
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!seen || held) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const t = window.setTimeout(() => setActive((a) => (a + 1) % 3), CONNECT_MS)
    return () => window.clearTimeout(t)
  }, [active, seen, held])

  const frames = [
    {
      title: "Add one address",
      body: "Paste it into your AI app as an MCP server.",
      screen: (
        <div className="ks-cx-config">
          <span className="ks-cx-cap">Your AI app, MCP servers</span>
          <div className="ks-cx-row">
            <span>Name</span>
            <b>scorci</b>
          </div>
          <div className="ks-cx-row">
            <span>URL</span>
            <b className="ks-cx-type" key={`u${active}`}>
              {mcp}
            </b>
          </div>
        </div>
      ),
      extra: <CopyAddress value={mcp} />,
    },
    {
      title: "Approve once",
      body: "Your app opens Scorci in the browser. Sign in and allow it. There are no keys to copy.",
      screen: (
        <div className="ks-cx-consent">
          <KsStar />
          <p>
            <b>Claude</b> wants to use your Scorci desktop
          </p>
          <ul>
            <li>See and control the desktop</li>
            <li>Ask you for help when it is stuck</li>
          </ul>
          <div className="ks-cx-buttons">
            <span>Deny</span>
            <span className="ks-cx-allow">Allow</span>
          </div>
        </div>
      ),
    },
    {
      title: "Ask in plain words",
      body: "Then watch it work, send notes, and get the report at the end.",
      screen: (
        <div className="ks-cx-chat">
          <p className="ks-cx-you" key={`c${active}`}>
            Fork into three and compare fares to Lisbon on each airline&rsquo;s
            site.
          </p>
          <p className="ks-cx-agent">
            <i />
            Three desktops open. Watching all three now.
          </p>
        </div>
      ),
    },
  ]

  return (
    <ol
      ref={box}
      className="ks-cx"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      style={{ ["--cx" as string]: active }}
    >
      <span className="ks-cx-track" aria-hidden>
        <i />
      </span>
      {frames.map((f, i) => (
        <li key={f.title} className={i === active ? "is-on" : undefined}>
          <button
            type="button"
            className="ks-cx-frame"
            aria-label={`Step ${i + 1}: ${f.title}`}
            aria-pressed={i === active}
            onClick={() => setActive(i)}
          >
            {f.screen}
          </button>
          <div className="ks-cx-text">
            <h3>
              <span className="ks-num">{i + 1}</span>
              {f.title}
            </h3>
            <p>{f.body}</p>
            {f.extra}
          </div>
        </li>
      ))}
    </ol>
  )
}

function KsStar() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="ks-cx-star" src="/brand/mark.svg" alt="" aria-hidden />
}
