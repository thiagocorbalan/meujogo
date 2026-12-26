export interface OpeningSeason {
  readonly name: string
  readonly startsOn: string
}

const SAO_PAULO_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

export function openingSeason(now: Date): OpeningSeason {
  const parts = new Map(
    SAO_PAULO_DATE.formatToParts(now).map(({ type, value }) => [type, value])
  )
  const year = String(parts.get("year"))
  return {
    name: year,
    startsOn: `${year}-${parts.get("month")}-${parts.get("day")}`,
  }
}
