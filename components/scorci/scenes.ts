import type { Scene } from "@/components/scorci/mosaic"

/** The two paintings the site is built around, with where their trees, sea and statues are. */

export const BAY: Scene = {
  src: "/scenes/scene-1.jpg",
  alt: "Painting of a marble temple and a statue above a blue bay, cypress trees swaying on the left",
  horizon: 0.565,
  sway: [{ x0: 0, x1: 0.56, y0: 0, y1: 1, from: "bottom" }],
}

export const ATHENA: Scene = {
  src: "/scenes/scene-2.jpg",
  alt: "A marble herm of Athena, head bowed under a rounded helmet with long ringlets falling to her shoulders, above the sea with a volcano across the bay, palm fronds overhead and a cypress on the right",
  horizon: 0.62,
  sway: [
    { x0: 0.78, x1: 1, y0: 0, y1: 1, from: "bottom" },
    { x0: 0, x1: 0.72, y0: 0, y1: 0.34, from: "top" },
  ],
  still: [{ x0: 0.2, x1: 0.46, y0: 0.08, y1: 1 }],
  leaf: { lum: 0.42, greenTolerance: 10 },
}
