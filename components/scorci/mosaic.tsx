"use client"

import { useCallback, useEffect, useRef } from "react"

/*
 * The banner: one painting redrawn as a fine woven dither, the way a scorci re-filmed a picture tube.
 * - On load the picture "tunes in": coarse blocks settle into the fine weave.
 * - Then it lives: the sea ripples and glints, and gusts of wind cross from left to right, ruffling the water
 *   and bending the cypresses. The weave itself stays still; only the colours under it move.
 * - Under the cursor a soft lens shows the painting without the weave.
 * The canvas is drawn at CSS-pixel resolution and scaled with image-rendering: pixelated, so cells stay crisp.
 */

type Grid = { cols: number; rows: number; cell: number; w: number; h: number }

const INTRO_MS = 1700
const FRAME_MS = 1000 / 30

// glyph masks per cell size, sparse to dense, like a type-written dither: each cell prints one "character"
const rows = (...r: string[]) => r.join("").split("").map(Number)
const GLYPHS: Record<number, number[][]> = {
  3: [
    rows("000", "010", "000"),
    rows("010", "000", "010"),
    rows("000", "111", "000"),
    rows("010", "111", "010"),
    rows("101", "010", "101"),
    rows("111", "000", "111"),
    rows("110", "111", "011"),
    rows("111", "101", "111"),
    rows("111", "111", "110"),
  ],
  4: [
    rows("0000", "0100", "0000", "0000"),
    rows("0100", "0000", "0100", "0000"),
    rows("0000", "1110", "0000", "0000"),
    rows("0100", "1110", "0100", "0000"),
    rows("1010", "0100", "1010", "0000"),
    rows("1110", "0000", "1110", "0000"),
    rows("0110", "1001", "1111", "1001"),
    rows("1010", "1111", "1010", "1111"),
    rows("0110", "1011", "1101", "0110"),
    rows("1111", "1101", "1111", "1011"),
    rows("1111", "1111", "1111", "1110"),
  ],
}
// how strongly the weave shows: strokes sit a little darker and the gaps a little lighter, by the same amount on
// average, so every cell keeps the painting's own colour (and nothing clips on bright sky or marble)
const WEAVE = 0.34
const COVER: Record<number, number[]> = Object.fromEntries(
  Object.entries(GLYPHS).map(([size, list]) => [
    size,
    list.map((m) => m.reduce((a, b) => a + b, 0) / m.length),
  ])
)

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const smooth = (t: number) => t * t * (3 - 2 * t)

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = "async"
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/** Where things move in a painting. Coordinates are fractions of the painting (0..1). */
export type Scene = {
  src: string
  alt: string
  /** where the sea meets the sky */
  horizon: number
  /** foliage that sways: `bottom` grows up from the ground (cypress), `top` hangs from above (palm fronds) */
  sway: {
    x0: number
    x1: number
    y0: number
    y1: number
    from: "bottom" | "top"
  }[]
  /** areas that never move (a statue in front of the sea) */
  still?: { x0: number; x1: number; y0: number; y1: number }[]
  /** how dark and green a cell must be to count as foliage */
  leaf?: { lum: number; greenTolerance: number }
}

type Layers = {
  cells: Float32Array // rgb per cell, the painting as is
  bg: Float32Array // rgb per cell with the trees painted out (what shows when they lean away)
  water: Uint8Array // 1 where the sea is
  tree: Float32Array // 1 where a tree or shrub is
  depth: Float32Array // per row: 0 at the horizon, 1 at the bottom of the frame (sea perspective)
  bend: Float32Array // per cell: how far foliage here leans in the wind (0..1)
  flutter: Float32Array // per cell: how much it trembles
}

/** Average the painting into one colour per cell (object-fit: cover, anchored at `focusY`), then find sea and trees. */
function build(
  img: HTMLImageElement,
  g: Grid,
  focusX: number,
  focusY: number,
  scene: Scene
): Layers {
  const n = g.cols * g.rows
  const c = document.createElement("canvas")
  c.width = g.cols
  c.height = g.rows
  const ctx = c.getContext("2d", { willReadFrequently: true })
  const out: Layers = {
    cells: new Float32Array(n * 3),
    bg: new Float32Array(n * 3),
    water: new Uint8Array(n),
    tree: new Float32Array(n),
    depth: new Float32Array(g.rows),
    bend: new Float32Array(n),
    flutter: new Float32Array(n),
  }
  if (!ctx) return out
  const scale = Math.max(g.cols / img.naturalWidth, g.rows / img.naturalHeight)
  const sw = g.cols / scale
  const sh = g.rows / scale
  const sx = (img.naturalWidth - sw) * focusX
  const sy = (img.naturalHeight - sh) * focusY
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, g.cols, g.rows)
  const d = ctx.getImageData(0, 0, g.cols, g.rows).data

  // where each cell sits in the painting, 0..1
  const fx = (cx: number) => (sx + (cx + 0.5) / scale) / img.naturalWidth
  const fy = (cy: number) => (sy + (cy + 0.5) / scale) / img.naturalHeight
  const HORIZON = scene.horizon
  const leaf = scene.leaf ?? { lum: 0.3, greenTolerance: 6 }
  const inside = (
    r: { x0: number; x1: number; y0: number; y1: number },
    x: number,
    y: number
  ) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1

  for (let i = 0; i < n; i++) {
    const cx = i % g.cols
    const cy = (i / g.cols) | 0
    const r = d[i * 4]
    const gg = d[i * 4 + 1]
    const b = d[i * 4 + 2]
    out.cells[i * 3] = r
    out.cells[i * 3 + 1] = gg
    out.cells[i * 3 + 2] = b
    const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255
    const x = fx(cx)
    const y = fy(cy)
    const held = scene.still?.some((rect) => inside(rect, x, y)) ?? false
    const isWater =
      !held && b > r + 18 && b >= gg && y > HORIZON - 0.01 && lum < 0.6
    out.water[i] = isWater ? 1 : 0
    const region = held
      ? undefined
      : scene.sway.find((rect) => inside(rect, x, y))
    if (region) {
      const span = Math.max(0.001, region.y1 - region.y0)
      if (region.from === "bottom") {
        const h = (region.y1 - y) / span
        out.bend[i] = h * h
        out.flutter[i] = 1
      } else {
        // fronds hang from above: the tips, lower down, swing the most
        const h = (y - region.y0) / span
        out.bend[i] = 0.18 + 0.82 * Math.pow(Math.max(0, h), 1.4)
        out.flutter[i] = 1.8
      }
      out.tree[i] =
        !isWater && lum < leaf.lum && gg >= b - leaf.greenTolerance ? 1 : 0
    }
  }
  for (let cy = 0; cy < g.rows; cy++)
    out.depth[cy] = Math.max(0, Math.min(1, (fy(cy) - HORIZON) / (1 - HORIZON)))

  // paint the trees out, row by row, from the nearest open cells on either side
  out.bg.set(out.cells)
  for (let cy = 0; cy < g.rows; cy++) {
    const row = cy * g.cols
    let cx = 0
    while (cx < g.cols) {
      if (!out.tree[row + cx]) {
        cx++
        continue
      }
      const start = cx
      while (cx < g.cols && out.tree[row + cx]) cx++
      const left = start - 1
      const right = cx
      for (let k = start; k < right; k++) {
        const t =
          left < 0 ? 1 : right >= g.cols ? 0 : (k - left) / (right - left)
        for (let ch = 0; ch < 3; ch++) {
          const a =
            left < 0
              ? out.cells[(row + right) * 3 + ch]
              : out.cells[(row + left) * 3 + ch]
          const z = right >= g.cols ? a : out.cells[(row + right) * 3 + ch]
          out.bg[(row + k) * 3 + ch] = a + (z - a) * t
        }
      }
    }
  }
  return out
}

/** Wind: a slow swell with gusts now and then. `x` (0..1) delays the gust so it crosses the frame left to right. */
function wind(t: number, x: number) {
  const u = t - x * 1.6
  const base = 0.22 + 0.08 * Math.sin(u * 0.31)
  // a gust every ~9 s, rising over ~2 s and easing off over ~4 s
  const phase = (((u + 3) % 9.2) + 9.2) % 9.2
  const gust =
    phase < 2 ? smooth(phase / 2) : phase < 6 ? 1 - smooth((phase - 2) / 4) : 0
  return base + gust * (0.62 + 0.18 * Math.sin(Math.floor((u + 3) / 9.2) * 2.7))
}

export function Mosaic({
  scene,
  height,
  focusX = 0.5,
  focusY = 0.55,
  live = true,
  mono = false,
  signal = 1,
  className,
}: {
  scene: Scene
  /** a CSS height; leave it out to size the banner from CSS (e.g. aspect-ratio on `className`) */
  height?: string
  focusX?: number
  focusY?: number
  live?: boolean
  /** draw the weave in warm greys only */
  mono?: boolean
  /** 0..1: below 1 the live picture is drawn in coarser blocks, like a set still tuning in */
  signal?: number
  className?: string
}) {
  const signalRef = useRef(signal)
  useEffect(() => {
    signalRef.current = signal
  }, [signal])
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const lens = useRef<HTMLDivElement>(null)
  const state = useRef({
    grid: null as Grid | null,
    image: null as HTMLImageElement | null,
    layers: null as Layers | null,
    jitter: new Float32Array(0),
    frame: null as ImageData | null,
    raf: 0,
    visible: true,
    reduced: false,
    introDone: false,
    sig: 1,
    start: 0,
  })

  /** Paint the frame; `colorAt` fills [r, g, b, lift] for a cell. */
  const paint = useCallback(
    (colorAt: (cx: number, cy: number, out: number[]) => void) => {
      const s = state.current
      const g = s.grid
      const ctx = canvas.current?.getContext("2d")
      if (!g || !ctx || !s.frame) return
      const buf = new Uint32Array(s.frame.data.buffer)
      const glyphs = GLYPHS[g.cell]
      const cover = COVER[g.cell]
      const top = glyphs.length - 1
      const out = [0, 0, 0, 0]
      for (let cy = 0; cy < g.rows; cy++) {
        for (let cx = 0; cx < g.cols; cx++) {
          colorAt(cx, cy, out)
          const j = s.jitter[cy * g.cols + cx]
          const lift = out[3]
          // the painting's colour as is; the glyph is picked by brightness with a little hand-set noise
          let r0 = out[0] + lift
          let g0 = out[1] + lift
          let b0 = out[2] + lift
          if (mono) {
            const y = r0 * 0.3 + g0 * 0.59 + b0 * 0.11
            r0 = y * 1.02 + 2
            g0 = y
            b0 = y * 0.96
          }
          const lum = Math.min(1, (r0 * 0.3 + g0 * 0.59 + b0 * 0.11) / 255)
          const gi = Math.max(
            0,
            Math.min(
              top,
              Math.round(Math.pow(Math.max(0, lum), 0.8) * top + j * 2.4)
            )
          )
          const mask = glyphs[gi]
          const c = cover[gi]
          // stroke and gap offsets that average to zero across the cell, limited by the headroom at this brightness
          const amp = WEAVE * 255 * Math.min(lum, 1 - lum) * 2
          const dStroke = -amp * (1 - c)
          const dGap = amp * c
          for (let py = 0; py < g.cell; py++) {
            const row = (cy * g.cell + py) * g.w + cx * g.cell
            for (let px = 0; px < g.cell; px++) {
              const on = mask[py * g.cell + px]
              const add = on ? dStroke : dGap
              const r = Math.max(0, Math.min(255, r0 + add)) | 0
              const gg = Math.max(0, Math.min(255, g0 + add)) | 0
              const b = Math.max(0, Math.min(255, b0 + add)) | 0
              buf[row + px] = 0xff000000 | (b << 16) | (gg << 8) | r
            }
          }
        }
      }
      ctx.putImageData(s.frame, 0, 0)
    },
    [mono]
  )

  /** The painting at time `t` (seconds): sea and trees moving with the wind. */
  const living = useCallback((t: number) => {
    const s = state.current
    const g = s.grid
    const L = s.layers
    if (!g || !L)
      return (_cx: number, _cy: number, out: number[]) => void out.fill(0)
    const { cells, bg, water, tree, depth, bend, flutter } = L
    const cols = g.cols
    // wind sampled once per column band for this frame
    const bands = 24
    const w = new Float32Array(bands + 1)
    for (let i = 0; i <= bands; i++) w[i] = wind(t, i / bands)
    const windAt = (cx: number) => {
      const f = (cx / cols) * bands
      const i = Math.min(bands - 1, f | 0)
      return w[i] + (w[i + 1] - w[i]) * (f - i)
    }
    // sample a layer with a fractional horizontal offset
    const lerp3 = (arr: Float32Array, x: number, cy: number, out: number[]) => {
      const xc = Math.max(0, Math.min(cols - 1.001, x))
      const x0 = xc | 0
      const f = xc - x0
      const a = (cy * cols + x0) * 3
      const b = a + 3
      out[0] = arr[a] + (arr[b] - arr[a]) * f
      out[1] = arr[a + 1] + (arr[b + 1] - arr[a + 1]) * f
      out[2] = arr[a + 2] + (arr[b + 2] - arr[a + 2]) * f
    }
    const treeAt = (x: number, cy: number) => {
      const xc = Math.max(0, Math.min(cols - 1.001, x))
      const x0 = xc | 0
      const f = xc - x0
      const i = cy * cols + x0
      return tree[i] + (tree[i + 1] - tree[i]) * f
    }
    const tmp = [0, 0, 0]
    const scale = 4 / g.cell // offsets are tuned in 4px cells

    return (cx: number, cy: number, out: number[]) => {
      const i = cy * cols + cx
      const wv = windAt(cx)
      out[3] = 0

      // the sea: rows of swell that grow toward the viewer, ruffled harder where a gust passes
      if (water[i]) {
        const dz = depth[cy]
        const near = 0.25 + dz * dz * 1.9
        const freq = 0.9 - dz * 0.55
        const swell =
          Math.sin(
            cy * freq * 2.1 - t * 1.25 + Math.sin(cx * 0.045 + t * 0.35) * 1.6
          ) *
            near *
            (0.55 + wv) +
          Math.sin(cx * 0.09 - t * 0.8 + cy * 0.35) * 0.35 * near
        lerp3(bg, cx + swell * 1.6 * scale, cy, tmp)
        // glints where two wave trains crest together; a gust darkens the water and scatters more of them
        const crest =
          Math.sin(cx * 0.23 + cy * 1.7 - t * 1.6) *
          Math.sin(cx * 0.061 - t * 0.55 + cy * 0.42)
        const glint =
          crest > 0.72
            ? Math.pow((crest - 0.72) / 0.28, 2) * (40 + 70 * wv) * (0.4 + dz)
            : 0
        const shade =
          1 -
          Math.max(0, wv - 0.3) * 0.16 +
          Math.sin(cy * 1.3 - t * 2 + cx * 0.02) * 0.025 * near
        out[0] = tmp[0] * shade
        out[1] = tmp[1] * shade
        out[2] = tmp[2] * shade
        out[3] = glint
      } else {
        out[0] = bg[i * 3]
        out[1] = bg[i * 3 + 1]
        out[2] = bg[i * 3 + 2]
      }

      // the foliage: leans with the wind (cypress from the ground, fronds from above), with a flutter in the leaves
      const k = bend[i]
      if (k === 0) return
      const lean =
        (wv * 2.6 +
          Math.sin(t * 2.3 + cy * 0.07 + cx * 0.03) *
            0.25 *
            (0.4 + wv) *
            flutter[i]) *
        k *
        scale
      const srcX = cx - lean
      const a = treeAt(srcX, cy)
      if (a > 0.01) {
        lerp3(cells, srcX, cy, tmp)
        out[0] += (tmp[0] - out[0]) * a
        out[1] += (tmp[1] - out[1]) * a
        out[2] += (tmp[2] - out[2]) * a
        out[3] *= 1 - a
      }
    }
  }, [])

  /** Build the grid for the current size and re-sample the painting. */
  const layout = useCallback(() => {
    const s = state.current
    const el = wrap.current
    const cv = canvas.current
    if (!el || !cv || !s.image) return
    const rect = el.getBoundingClientRect()
    const cell = rect.width >= 900 ? 4 : 3
    const cols = Math.ceil(rect.width / cell)
    const rowsN = Math.ceil(rect.height / cell)
    const g: Grid = { cols, rows: rowsN, cell, w: cols * cell, h: rowsN * cell }
    s.grid = g
    cv.width = g.w
    cv.height = g.h
    s.frame = new ImageData(g.w, g.h)
    s.layers = build(s.image, g, focusX, focusY, scene)
    // a fixed per-cell tremor so the weave never looks like a flat filter
    s.jitter = new Float32Array(cols * rowsN)
    let seed = 7
    for (let i = 0; i < s.jitter.length; i++) {
      seed = (seed * 16807) % 2147483647
      s.jitter[i] = seed / 2147483647 - 0.5
    }
  }, [focusX, focusY, scene])

  const still = useCallback(() => {
    const s = state.current
    const L = s.layers
    const g = s.grid
    if (!L || !g) return
    paint((cx, cy, out) => {
      const i = (cy * g.cols + cx) * 3
      out[0] = L.cells[i]
      out[1] = L.cells[i + 1]
      out[2] = L.cells[i + 2]
      out[3] = 0
    })
  }, [paint])

  // load, lay out, tune in, then live
  useEffect(() => {
    const s = state.current
    s.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let cancelled = false
    void loadImage(scene.src).then((img) => {
      if (cancelled) return
      s.image = img
      layout()
      if (!s.grid || !s.layers) return
      if (s.reduced) {
        s.introDone = true
        still()
        return
      }
      const begin = performance.now()
      s.start = begin
      s.sig = signalRef.current
      let last = 0
      const tick = (now: number) => {
        s.raf = requestAnimationFrame(tick)
        const gc = s.grid
        const cur = s.layers
        if (!gc || !cur) return
        if (!s.introDone) {
          const t = Math.min(1, (now - begin) / INTRO_MS)
          const e = easeOut(t)
          const k = Math.max(
            1,
            Math.round(18 * (1 - e)),
            Math.round(1 + (1 - signalRef.current) * 16)
          )
          const white = Math.pow(1 - e, 2.4)
          if (k <= 1 && live) {
            paint(living((now - s.start) / 1000))
          } else {
            paint((cx, cy, out) => {
              const bx = Math.min(
                gc.cols - 1,
                Math.floor(cx / k) * k + (k >> 1)
              )
              const by = Math.min(
                gc.rows - 1,
                Math.floor(cy / k) * k + (k >> 1)
              )
              const i = (by * gc.cols + bx) * 3
              out[0] = cur.cells[i] + (255 - cur.cells[i]) * white
              out[1] = cur.cells[i + 1] + (255 - cur.cells[i + 1]) * white
              out[2] = cur.cells[i + 2] + (255 - cur.cells[i + 2]) * white
              out[3] = 0
            })
          }
          if (t >= 1) {
            s.introDone = true
            if (!live) cancelAnimationFrame(s.raf)
          }
          return
        }
        if (!s.visible || document.hidden || now - last < FRAME_MS) return
        last = now
        // ease toward the wanted signal so the picture tunes in smoothly
        s.sig += (signalRef.current - s.sig) * 0.14
        const f = living((now - s.start) / 1000)
        const k = Math.max(1, Math.round(1 + (1 - Math.min(1, s.sig)) * 16))
        if (k <= 1) {
          paint(f)
        } else {
          paint((cx, cy, out) => {
            const bx = Math.min(gc.cols - 1, Math.floor(cx / k) * k + (k >> 1))
            const by = Math.min(gc.rows - 1, Math.floor(cy / k) * k + (k >> 1))
            f(bx, by, out)
          })
        }
      }
      s.raf = requestAnimationFrame(tick)
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(s.raf)
    }
  }, [scene.src, live, layout, paint, living, still])

  // keep the weave sharp on resize, and stop drawing while off screen
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const s = state.current
    let timer = 0
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!s.image || !s.introDone) return
        layout()
        if (!live || s.reduced) still()
      }, 120)
    })
    ro.observe(el)
    const io = new IntersectionObserver(([e]) => {
      s.visible = e.isIntersecting
    })
    io.observe(el)
    return () => {
      ro.disconnect()
      io.disconnect()
      window.clearTimeout(timer)
    }
  }, [layout, live, still])

  // the lens follows the pointer
  const onMove = (e: React.PointerEvent) => {
    const el = lens.current
    if (!el || e.pointerType !== "mouse") return
    const r = e.currentTarget.getBoundingClientRect()
    el.style.setProperty("--mx", `${e.clientX - r.left}px`)
    el.style.setProperty("--my", `${e.clientY - r.top}px`)
    el.dataset.on = "1"
  }
  const onLeave = () => {
    if (lens.current) lens.current.dataset.on = "0"
  }

  return (
    <div
      ref={wrap}
      className={`ks-mosaic ${className ?? ""}`}
      style={height ? { height } : undefined}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      role="img"
      aria-label={scene.alt}
    >
      <canvas ref={canvas} className="ks-mosaic-canvas" aria-hidden />
      <div ref={lens} className="ks-lens" data-on="0" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- full-bleed painting behind a CSS mask */}
        <img
          src={scene.src}
          alt=""
          style={{ objectPosition: `${focusX * 100}% ${focusY * 100}%` }}
        />
      </div>
    </div>
  )
}
