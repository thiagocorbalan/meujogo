import type { ClockPause } from "./types.ts"

export function assertInstant(name: string, instant: number): void {
  if (!Number.isFinite(instant)) {
    throw new RangeError(`${name} must be an instant, got ${String(instant)}`)
  }
}

export function inOrder<Pause extends ClockPause>(
  pauses: readonly Pause[]
): Pause[] {
  // Two open pauses give `Infinity - Infinity`, and the order cannot be `NaN`.
  return pauses.toSorted(
    (a, b) => a.pausedAt - b.pausedAt || endOf(a) - endOf(b) || 0
  )
}

/** One after the other, from the start of the match, with only the last one open. */
export function assertPauses(
  ordered: readonly ClockPause[],
  startedAt: number
): void {
  const seen = new Set<string>()
  let previousEnd = startedAt
  for (const pause of ordered) {
    const { clientEventId, pausedAt, resumedAt } = pause
    assertInstant("pausedAt", pausedAt)
    if (resumedAt !== null) assertInstant("resumedAt", resumedAt)
    if (seen.has(clientEventId)) {
      throw new RangeError(`duplicate pause: ${clientEventId}`)
    }
    if (pausedAt < previousEnd || endOf(pause) < pausedAt) {
      throw new RangeError(`pause out of order: ${clientEventId}`)
    }
    seen.add(clientEventId)
    previousEnd = endOf(pause)
  }
}

function endOf({ resumedAt }: ClockPause): number {
  return resumedAt ?? Infinity
}
