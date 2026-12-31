import type { AttendancePlayer } from "@meujogo/shared"
import type { NightSquad } from "../../../lineup/squad"
import { exampleMatch, idOf } from "./example"

export const OUTSIDE = { GIL: idOf(60), EVA: idOf(61), IVO: idOf(62), KIM: idOf(63) }

const playerOf = (id: string, fields: Partial<AttendancePlayer>): AttendancePlayer => ({
  id,
  name: id,
  nickname: null,
  avatarUrl: null,
  position: "outfield",
  type: "regular",
  elo: 1200,
  isMe: false,
  status: "confirmed",
  queuePosition: null,
  teamId: null,
  isActive: true,
  ...fields,
})

/** Who plays `exampleMatch`, with one in the queue, one of a team that waits, one of the group and a free goalkeeper. */
export function exampleSquad(): NightSquad {
  const { a, b } = exampleMatch().teams
  const playing = [a, b].flatMap(({ id: teamId, players }) =>
    players.map(({ id, role }) => playerOf(id, { position: role, teamId: role === "goalkeeper" ? null : teamId }))
  )
  return {
    goalkeeperMode: "fixed",
    fieldPlayersPerTeam: 2,
    players: [
      ...playing,
      playerOf(OUTSIDE.GIL, { status: "queued", queuePosition: 1 }),
      playerOf(OUTSIDE.EVA, { teamId: idOf(70) }),
      playerOf(OUTSIDE.IVO, { status: null }),
      playerOf(OUTSIDE.KIM, { position: "goalkeeper" }),
    ],
  }
}
