import { readFileSync } from "node:fs"
import { join } from "node:path"

export const ogSize = {
  width: 1200,
  height: 630,
}

export const ogContentType = "image/png"

// ImageResponse cannot read CSS variables, so the palette is written out.
const INK = "#111111"
const MUTE = "#737373"
const LINE = "#EBEBEB"

function svgData(file: string) {
  const b = readFileSync(join(process.cwd(), "public/brand", file))
  return `data:image/svg+xml;base64,${b.toString("base64")}`
}

/** The mark: a marble head in white on a black disc. */
function Star({ size }: { size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={svgData("mark.svg")} width={size} height={size} alt="" />
}

function strip() {
  try {
    const b = readFileSync(join(process.cwd(), "public/scenes/og-strip.jpg"))
    return `data:image/jpeg;base64,${b.toString("base64")}`
  } catch {
    return null
  }
}

export function OgCard({ endpoint }: { endpoint: string }) {
  const art = strip()
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#FFFFFF",
        color: INK,
      }}
    >
      {art ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={art}
          width={1200}
          height={300}
          alt=""
          style={{ width: 1200, height: 300, objectFit: "cover" }}
        />
      ) : (
        <div
          style={{ display: "flex", height: 300, backgroundColor: "#F4F4F4" }}
        />
      )}
      <div
        style={{
          display: "flex",
          flex: 1,
          alignItems: "flex-end",
          justifyContent: "space-between",
          padding: "0 64px 56px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: "64px",
            fontWeight: 300,
            lineHeight: 1.02,
            letterSpacing: "-0.04em",
          }}
        >
          <div style={{ display: "flex" }}>Watch your agent work.</div>
          <div style={{ display: "flex" }}>Steer it as it goes.</div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: "18px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontSize: "30px",
            }}
          >
            <Star size={40} />
            <span style={{ fontWeight: 600 }}>scorci</span>
          </div>
          <div
            style={{
              display: "flex",
              padding: "10px 18px",
              borderRadius: "999px",
              border: `1px solid ${LINE}`,
              fontSize: "18px",
              color: MUTE,
            }}
          >
            {endpoint}
          </div>
        </div>
      </div>
    </div>
  )
}

/** App icon: the marble head in white on an ink square. */
export function MarkIcon({ size }: { size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={svgData("icon.svg")} width={size} height={size} alt="" />
}
