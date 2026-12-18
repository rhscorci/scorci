import { Albert_Sans } from "next/font/google"

/** One quiet Scandinavian grotesk for everything: light for display lines, regular for what you read or press. */
const albert = Albert_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--ks-sans",
})

export const ksSans = albert
/** kept so callers can still add both classes; display lines use the same family */
export const ksSerif = { variable: "" }
