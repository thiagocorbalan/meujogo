import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleRotation } from "./drizzle-rotation.js"

const session = { groupId: "group_1", sessionId: "session_1" }
const ref = { ...session, matchId: "match_1" }
const SCOPE = ["group_1", "session_1", "match_1"]
const MOVE = { teamId: "team_1", playerInId: "ana", playerOutId: "bia" }

function using(answer: (text: string) => unknown[][] = () => []) {
  const { db, queries } = databaseAnswering(answer)
  return { rotation: new DrizzleRotation(db), queries }
}

describe("DrizzleRotation (RN-002)", () => {
  it("reads and writes only in the match of the group and session", async () => {
    const { rotation, queries } = using()

    await rotation.listMoves(ref)
    await rotation.saveQueueTeam(ref, "team_1")
    await rotation.saveMoves(ref, [MOVE])

    const [moves, match, saved] = queries
    expect(moves?.text).toContain(`from "rotation_move" where`)
    expect(moves?.params).toEqual(SCOPE)
    expect(match?.text).toMatch(/^update "match" set "queue_team_id" = \$1/)
    expect(match?.params[0]).toBe("team_1")
    expect(match?.params.slice(-3)).toEqual(SCOPE)
    expect(saved?.params).toEqual([...SCOPE, "team_1", "ana", "bia"])
  })

  it("creates the team with how many matches came before it", async () => {
    const { rotation, queries } = using(() => [["team_3"]])

    await expect(
      rotation.createTeam(session, {
        ...{ name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" },
        ...{ position: 3, matchesBeforeCreation: 2 },
      })
    ).resolves.toBe("team_3")

    expect(queries[0]?.text).toMatch(/^insert into "team" /)
    expect(queries[0]?.params).toEqual([
      ...["group_1", "session_1", "Time Azul", "Azul", "#2F6FD6", 3, 2],
    ])
  })
})
