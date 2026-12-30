import { describe, expect, it } from "vitest"
import { SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { BetweenMatchesReader } from "./application/between-matches.js"

describe("BetweenMatchesReader, without the lock of the session", () => {
  it("leaves out a team formed after the matches that it read", async () => {
    const night = await SessionsNight.open()
    try {
      const { store } = night
      const { teamIds } = night.drawTeams()
      await night.play(teamIds, teamIds[0])
      const ref = { groupId: "racha", sessionId: TONIGHT }
      const session = await store.find(ref)
      if (!session) throw new Error("No session")
      const label = {
        name: "Time Azul",
        colorName: "Azul",
        colorHex: "#2F6FD6",
      }
      store.tables.teams.push({
        ...{ ...label, id: "late", sessionId: TONIGHT, position: 4 },
        matchesBeforeCreation: 2,
      })

      const { roster } = await new BetweenMatchesReader(
        store,
        store,
        store,
        store
      ).read(ref, session)

      expect(roster.teams.map(({ id }) => id)).toEqual(teamIds)
    } finally {
      await night.close()
    }
  })
})
