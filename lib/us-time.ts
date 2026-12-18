// Times in the app are shown in US Eastern time, labelled ET.
export const US_TIME_ZONE = "America/New_York"

export function usClock(iso: string | Date): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    timeZone: US_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
}

export function usDateTime(iso: string | Date): string {
  return `${new Date(iso).toLocaleString("en-US", {
    timeZone: US_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  })} ET`
}
