const TIME_ZONE = "America/Sao_Paulo"

const clockFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "medium" })
const weekdayFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, weekday: "long" })
const dayFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit" })

/** The clock on the wall in São Paulo, in the format of the date and time inputs: `2026-11-10` and `20:30`. */
export type Clock = { date: string; time: string }

/** `null` while a part is missing, or when there is no such day. */
export function toInstant({ date, time }: Clock): string | null {
  const wallMs = Date.parse(`${date}T${time}Z`)
  if (Number.isNaN(wallMs)) return null
  // The offset is asked twice because the first guess can fall on the other side of a clock change.
  const guessMs = wallMs - offsetMs(wallMs)
  return new Date(wallMs - offsetMs(guessMs)).toISOString()
}

export function toClock(instant: string): Clock {
  const [date = "", time = ""] = clockFormat.format(new Date(instant)).split(" ")
  return { date, time: time.slice(0, 5) }
}

/** "Terça, 10/11" */
export function dayLabel(instant: string): string {
  const name = weekday(instant)
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${shortDay(instant)}`
}

/** "10/11" */
export function shortDay(instant: string): string {
  return dayFormat.format(new Date(instant))
}

/** "terça" */
export function weekday(instant: string): string {
  return weekdayFormat.format(new Date(instant)).replace("-feira", "")
}

/** "20h" or "20h30" */
export function hourLabel(instant: string): string {
  const { hour, minutes } = hourOf(instant)
  return `${String(hour)}h${minutes === "00" ? "" : minutes}`
}

/** "das 20h" */
export function fromHour(instant: string): string {
  return `${isSingular(instant) ? "da" : "das"} ${hourLabel(instant)}`
}

/** "às 20h" */
export function atHour(instant: string): string {
  return `${isSingular(instant) ? "à" : "às"} ${hourLabel(instant)}`
}

function isSingular(instant: string): boolean {
  return hourOf(instant).hour < 2
}

function hourOf(instant: string): { hour: number; minutes: string } {
  const [hour, minutes = ""] = toClock(instant).time.split(":")
  return { hour: Number(hour), minutes }
}

/** How far the clock in São Paulo is from UTC. */
function offsetMs(instantMs: number): number {
  const wallMs = Date.parse(`${clockFormat.format(instantMs).replace(" ", "T")}Z`)
  return wallMs - Math.floor(instantMs / 1000) * 1000
}
