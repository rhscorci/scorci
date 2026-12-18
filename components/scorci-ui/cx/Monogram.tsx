// The Scorci mark: eight cubes, opened up around one centre, the way the hero cube floats on the page.
// Faces are lit from the top left: bone top, warm grey left, deep grey right. The front cube is the lacquer red.
import { useId } from "react"

type Face = "top" | "left" | "right"
export const MARK_VIEWBOX = "-2.245 -2.58 4.49 5.16"
export const PIECES: { f: Face; red: boolean; d: string }[] = [
  { f: "top", red: false, d: "M0 -1L0.866 -0.5L0 0L-0.866 -0.5Z" },
  { f: "left", red: false, d: "M-0.866 -0.5L0 0L0 1L-0.866 0.5Z" },
  { f: "right", red: false, d: "M0 0L0.866 -0.5L0.866 0.5L0 1Z" },
  { f: "top", red: false, d: "M0 -2.5L0.866 -2L0 -1.5L-0.866 -2Z" },
  { f: "left", red: false, d: "M-0.866 -2L0 -1.5L0 -0.5L-0.866 -1Z" },
  { f: "right", red: false, d: "M0 -1.5L0.866 -2L0.866 -1L0 -0.5Z" },
  {
    f: "top",
    red: false,
    d: "M-1.299 -0.25L-0.433 0.25L-1.299 0.75L-2.165 0.25Z",
  },
  {
    f: "left",
    red: false,
    d: "M-2.165 0.25L-1.299 0.75L-1.299 1.75L-2.165 1.25Z",
  },
  {
    f: "right",
    red: false,
    d: "M-1.299 0.75L-0.433 0.25L-0.433 1.25L-1.299 1.75Z",
  },
  { f: "top", red: false, d: "M1.299 -0.25L2.165 0.25L1.299 0.75L0.433 0.25Z" },
  { f: "left", red: false, d: "M0.433 0.25L1.299 0.75L1.299 1.75L0.433 1.25Z" },
  {
    f: "right",
    red: false,
    d: "M1.299 0.75L2.165 0.25L2.165 1.25L1.299 1.75Z",
  },
  {
    f: "top",
    red: false,
    d: "M-1.299 -1.75L-0.433 -1.25L-1.299 -0.75L-2.165 -1.25Z",
  },
  {
    f: "left",
    red: false,
    d: "M-2.165 -1.25L-1.299 -0.75L-1.299 0.25L-2.165 -0.25Z",
  },
  {
    f: "right",
    red: false,
    d: "M-1.299 -0.75L-0.433 -1.25L-0.433 -0.25L-1.299 0.25Z",
  },
  {
    f: "top",
    red: false,
    d: "M1.299 -1.75L2.165 -1.25L1.299 -0.75L0.433 -1.25Z",
  },
  {
    f: "left",
    red: false,
    d: "M0.433 -1.25L1.299 -0.75L1.299 0.25L0.433 -0.25Z",
  },
  {
    f: "right",
    red: false,
    d: "M1.299 -0.75L2.165 -1.25L2.165 -0.25L1.299 0.25Z",
  },
  { f: "top", red: false, d: "M0 0.5L0.866 1L0 1.5L-0.866 1Z" },
  { f: "left", red: false, d: "M-0.866 1L0 1.5L0 2.5L-0.866 2Z" },
  { f: "right", red: false, d: "M0 1.5L0.866 1L0.866 2L0 2.5Z" },
  { f: "top", red: true, d: "M0 -1L0.866 -0.5L0 0L-0.866 -0.5Z" },
  { f: "left", red: true, d: "M-0.866 -0.5L0 0L0 1L-0.866 0.5Z" },
  { f: "right", red: true, d: "M0 0L0.866 -0.5L0.866 0.5L0 1Z" },
]

const FILL: Record<Face, [string, string]> = {
  top: ["#ffffff", "#ebe6de"],
  left: ["#cfc7bd", "#b4aba0"],
  right: ["#7d736b", "#5a514b"],
}
const RED: Record<Face, [string, string]> = {
  top: ["#f6727f", "#e2263b"],
  left: ["#d81f35", "#b8172b"],
  right: ["#9c1126", "#7a0b1d"],
}

export function Monogram({
  className = "",
  draw = false,
}: {
  className?: string
  draw?: boolean
}) {
  const id = useId().replace(/:/g, "")
  return (
    <svg viewBox={MARK_VIEWBOX} fill="none" className={className} aria-hidden>
      <defs>
        {(["top", "left", "right"] as Face[]).flatMap((f) => [
          <linearGradient key={f} id={id + f} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={FILL[f][0]} />
            <stop offset="1" stopColor={FILL[f][1]} />
          </linearGradient>,
          <linearGradient
            key={"r" + f}
            id={id + "r" + f}
            x1="0"
            y1="0"
            x2="0.4"
            y2="1"
          >
            <stop offset="0" stopColor={RED[f][0]} />
            <stop offset="1" stopColor={RED[f][1]} />
          </linearGradient>,
        ])}
      </defs>
      <g
        className={draw ? "mark-faces" : undefined}
        stroke="rgba(26,21,18,0.18)"
        strokeWidth="0.02"
        strokeLinejoin="round"
      >
        {PIECES.map((p, i) => (
          <path
            key={i}
            d={p.d}
            fill={`url(#${id}${p.red ? "r" : ""}${p.f})`}
            style={
              draw
                ? { animationDelay: `${600 + Math.floor(i / 3) * 90}ms` }
                : undefined
            }
          />
        ))}
      </g>
      {draw && (
        <g
          stroke="#1a1512"
          strokeWidth="0.03"
          strokeLinejoin="round"
          className="mark-lines"
        >
          {PIECES.map((p, i) => (
            <path
              key={i}
              d={p.d}
              pathLength={1}
              className="draw"
              style={{ animationDelay: `${Math.floor(i / 3) * 70}ms` }}
            />
          ))}
        </g>
      )}
    </svg>
  )
}
