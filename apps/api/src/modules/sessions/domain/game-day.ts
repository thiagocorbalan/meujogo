const TIME_ZONE = "America/Sao_Paulo"
const HOUR_MS = 60 * 60 * 1000
const WEEK_MS = 7 * 24 * HOUR_MS
/** The day on which the clock goes back. */
const LONGEST_DAY_MS = 25 * HOUR_MS

const dayFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
})

const clockFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
  timeStyle: "medium",
})

const shortDayFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
})

export interface Period {
  readonly from: Date
  readonly to: Date
}

export function isSameDay(one: Date, other: Date): boolean {
  return dayFormat.format(one) === dayFormat.format(other)
}

/** "05/01 às 20h" or "05/01 às 20h30" */
export function dayAndHourOf(instant: Date): string {
  const [, time = ""] = clockFormat.format(instant).split(" ")
  const [hours, minutes = "00"] = time.split(":")
  const hour = Number(hours)
  const at = hour < 2 ? "à" : "às"
  const clock = `${String(hour)}h${minutes === "00" ? "" : minutes}`
  return `${shortDayFormat.format(instant)} ${at} ${clock}`
}

/** Reaches every instant of the same day, and some of the days beside it. */
export function aroundTheDayOf(instant: Date): Period {
  const time = instant.getTime()
  return {
    from: new Date(time - LONGEST_DAY_MS),
    to: new Date(time + LONGEST_DAY_MS),
  }
}

/** The first one after both `last` and `now`, on the same day of the week and time. */
export function nextWeeklyDate(last: Date, now: Date): Date {
  const elapsedWeeks = Math.floor((now.getTime() - last.getTime()) / WEEK_MS)
  let weeks = Math.max(1, elapsedWeeks)
  while (weeksAfter(last, weeks) <= now) weeks += 1
  return weeksAfter(last, weeks)
}

/** At the same time on the clock, even when the clock changes in between. */
function weeksAfter(instant: Date, weeks: number): Date {
  const next = new Date(instant.getTime() + weeks * WEEK_MS)
  return new Date(next.getTime() + clockOffsetMs(instant) - clockOffsetMs(next))
}

function clockOffsetMs(instant: Date): number {
  const clock = Date.parse(`${clockFormat.format(instant).replace(" ", "T")}Z`)
  return clock - Math.floor(instant.getTime() / 1000) * 1000
}
