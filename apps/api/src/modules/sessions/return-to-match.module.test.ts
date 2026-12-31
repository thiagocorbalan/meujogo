import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const [LEFT, BACK, LEFT_AGAIN, BACK_AGAIN] = [1, 2, 3, 4].map(eventIdOf) as [
  string,
  string,
  string,
  string,
]
const TEMPORARY = { type: "temporary" }

let night: SessionsNight
let match: RunningMatch
/** Of the first team. */
let ana: string
let bia: string
let queued: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  ;[ana, bia] = [match.player(0, 0), match.player(0, 1)]
  queued = String(night.queue()[0])
  vi.setSystemTime(at(60))
  await match.substitute(ana, queued, LEFT, TEMPORARY)
  vi.setSystemTime(at(80))
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const members = () => night.membersOf(String(match.teamIds[0]))
const staysOf = (id: string) =>
  night.store.tables.participations
    .filter(({ playerId }) => playerId === id)
    .map(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS])
const squad = () => {
  const { members: rows, answers, players, injuries } = night.store.tables
  return structuredClone({ rows, answers, players, injuries })
}

describe("who left comes back in the same match", () => {
  const comeBack = () =>
    match.substitute(bia, ana, BACK, { ...TEMPORARY, playedS: 80 })

  it("twice, and nothing of the session changes until the end of the match", async () => {
    const before = squad()
    const { status, body } = await comeBack()
    expect(status).toBe(200)
    expect(body.participations).toContainEqual({
      ...{ playerId: ana, teamId: match.teamIds[0], role: "outfield" },
      ...{ enteredAtS: 80, leftAtS: null },
    })
    vi.setSystemTime(at(90))
    const out = { ...TEMPORARY, playedS: 90 }
    await match.substitute(ana, bia, LEFT_AGAIN, out)
    vi.setSystemTime(at(95))
    const again = { ...TEMPORARY, playedS: 95 }
    await match.substitute(queued, ana, BACK_AGAIN, again)
    await match.score(match.player(1, 0), eventIdOf(9), { playedS: 95 })
    vi.setSystemTime(at(100))
    expect((await match.finish()).body.status).toBe("finished")

    expect(staysOf(ana)).toEqual([
      [0, 60],
      [80, 90],
      [95, 100],
    ])
    expect(staysOf(queued)).toEqual([[60, 95]])
    expect(squad()).toEqual(before)
  })

  it("undone, leaves the match as it was", async () => {
    const before = structuredClone(night.store.tables.participations)
    await comeBack()
    await expect(match.undo(LEFT)).resolves.toMatchObject({
      ...{ status: 409, body: { code: "not_last_event" } },
    })
    expect((await match.undo(BACK)).status).toBe(200)
    expect(night.store.tables.participations).toEqual(before)
  })

  it("in the place of who got hurt, who then leaves the team", async () => {
    const team = members()
    const before = squad()
    const hurt = { reason: "injury", playedS: 80 }
    const { status } = await match.substitute(bia, ana, BACK, hurt)

    expect(status).toBe(200)
    expect(match.onField(0)).toContain(ana)
    expect(members()).toEqual(team.filter((id) => id !== bia))
    expect(night.answerOf(bia)).toBe("injured")

    expect((await match.undo(BACK)).status).toBe(200)
    expect(members().toSorted()).toEqual(team.toSorted())
    expect(squad().players).toEqual(before.players)
    expect(night.answerOf(bia)).toBe("confirmed")
  })

  it("in the line of who goes to the goal", async () => {
    const { status } = await match.changeGoalkeeper(bia, BACK, {
      ...{ outPlayerId: match.keepers[0], replacementPlayerId: ana },
      match: { id: match.id, playedS: 80, seenPauses: [] },
    })
    expect(status).toBe(200)
    expect(staysOf(ana)).toEqual([
      [0, 60],
      [80, null],
    ])
  })

  it("never for good, and it says why", async () => {
    const before = structuredClone(night.store.tables)
    await expect(
      match.substitute(bia, ana, BACK, { playedS: 80 })
    ).resolves.toMatchObject({
      status: 400,
      body: {
        details: {
          fields: { type: ["Quem já é do time volta só para esta partida."] },
        },
      },
    })
    expect(night.store.tables).toEqual(before)
  })
})
