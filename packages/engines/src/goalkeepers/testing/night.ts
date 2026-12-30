import type { SessionPlayer } from "../types.ts"

export const TWO_TEAMS = ["red", "blue"]
export const THREE_TEAMS = ["red", "blue", "green"]

export const MATCH = { teamAId: "red", teamBId: "blue" }

export const KEEPERS: SessionPlayer[] = ["keeper1", "keeper2", "keeper3"].map(
  (id) => ({ id, situation: "available_goalkeeper" })
)

export const FIELD: SessionPlayer[] = [
  { id: "red1", situation: "on_field", teamId: "red" },
  { id: "red2", situation: "on_field", teamId: "red" },
  { id: "blue1", situation: "on_field", teamId: "blue" },
  { id: "blue2", situation: "on_field", teamId: "blue" },
]

export const WAITING: SessionPlayer[] = [
  { id: "green1", situation: "waiting_team" },
  { id: "green2", situation: "waiting_team" },
]

export const QUEUE: SessionPlayer[] = [
  { id: "queue1", situation: "queue" },
  { id: "queue2", situation: "queue" },
]

export const INJURED: SessionPlayer = {
  id: "injured",
  situation: "unavailable",
}

export const EVERYONE: SessionPlayer[] = [
  ...KEEPERS,
  ...FIELD,
  ...WAITING,
  ...QUEUE,
  INJURED,
]
