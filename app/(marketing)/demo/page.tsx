import { LiveRun } from "@/components/scorci/live-run"
import { BRAND } from "@/lib/brand"
import { readLastDemo } from "@/lib/demo-last"
import { pageMetadata } from "@/lib/site"

export const dynamic = "force-dynamic"

export const metadata = pageMetadata({
  title: "Live demo",
  description: `Watch a real ${BRAND.name} desktop wake up, run a shell command, open Chrome, read a page, take a screenshot, lock out the agent during a human takeover and pause. No account needed.`,
  path: "/demo",
})

export default function DemoPage() {
  return (
    <section className="ks-demopage" aria-labelledby="ks-demo-title">
      <div className="ks-demopage-head">
        <h1 id="ks-demo-title" className="ks-display">
          See {BRAND.name} in 40 seconds
        </h1>
        <p>
          What it is, how to connect your AI app, and the three things it adds:
          talk to your agent mid-task, replay every step, and split one job
          across many desktops.
        </p>
      </div>
      <figure className="ks-demovideo">
        <video
          src="/demo/scorci-demo.mp4"
          poster="/demo/poster.jpg"
          controls
          playsInline
          preload="metadata"
          aria-label={`${BRAND.name} explained in 40 seconds`}
        />
      </figure>
      <div className="ks-demopage-head ks-demopage-head-live">
        <h2 className="ks-display">Watch it run</h2>
        <p>
          One button wakes a real {BRAND.name} desktop and runs what an agent
          would: a shell command, Chrome, a page read, a screenshot, a human
          takeover, then a pause that keeps disk and memory. No account needed.
        </p>
      </div>
      <LiveRun initial={readLastDemo()} />
    </section>
  )
}
