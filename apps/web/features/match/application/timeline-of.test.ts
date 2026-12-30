import type { MatchEvent } from "@meujogo/shared"
import { expect, test } from "vitest"
import { timelineOf } from "./timeline-of"
import { idOf } from "./testing/example"

const goalAt = (number: number, minuteS: number | null): MatchEvent => ({
  id: idOf(number),
  type: "goal",
  minuteS,
  teamId: idOf(1),
  playerId: idOf(2),
  isPenalty: false,
  relatedPlayerId: null,
  recordedByMe: true,
})

test("puts the newest first, whatever the order in which they were recorded", () => {
  const events = [goalAt(1, 120), goalAt(2, null), goalAt(3, 30), goalAt(4, 0), goalAt(5, 120)]

  expect(timelineOf(events).map(({ id }) => id)).toEqual([5, 1, 3, 4, 2].map(idOf))
})
