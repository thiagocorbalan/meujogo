import { nextMatchSchema, type NextMatch } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"
import type { SessionConfig } from "./domain/session.js"

const BLUE = { name: "Azul", hex: "#2F6FD6" }
const BLACK = { name: "Preto", hex: "#1C1426" }

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]
let queued: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const team = (index: number) => String(teamIds[index])
const idsOf = (items: readonly { id: string }[] = []) =>
  items.map(({ id }) => id)

/** Two teams, yellow and red, and their first match, that yellow won. */
async function played(config: Partial<SessionConfig> = {}): Promise<string> {
  ;({ teamIds, queued } = night.drawTeams(config, 2))
  const hexes = ["#F2C200", "#D93636"]
  store.tables.teams = store.tables.teams.map((row, index) => ({
    ...row,
    colorHex: String(hexes[index]),
  }))
  return night.play(teamIds, team(0))
}

const form = (vest: object = BLACK, position = 3, account = "mila") =>
  night.send(account, "POST", "/teams", { vest, position })

async function read(): Promise<NextMatch> {
  const { body } = await night.send("mila", "GET", "/next-match")
  return nextMatchSchema.parse(body)
}

async function expectRefused(
  call: () => ReturnType<typeof form>,
  status: number,
  error: object
) {
  const before = structuredClone(store.tables)
  expect(await call()).toMatchObject({ status, body: error })
  expect(store.tables).toEqual(before)
}

describe("POST /teams (UC-21, RN-098)", () => {
  it("offers the first ones of the queue with the next free color", async () => {
    await played()
    expect((await read()).newTeam).toBeNull()
    const others = night.enqueue(["Two", "Three", "Four"])

    const { newTeam } = await read()

    expect(newTeam).toMatchObject({ position: 3, vest: BLACK })
    expect(newTeam?.vestSet).toEqual(store.tables.vestSet)
    expect(idsOf(newTeam?.players)).toEqual([queued, ...others.slice(0, 2)])
  })

  it("forms the team, which plays next and ends the rotation of the queue", async () => {
    await played()
    const [two, three, four] = night.enqueue(["Two", "Three", "Four"])
    const vestSet = structuredClone(store.tables.vestSet)

    const { status, body } = await form(BLUE)

    expect(status).toBe(200)
    const created = store.tables.teams[2]
    expect(created).toMatchObject({
      name: "Time Azul",
      colorHex: BLUE.hex,
      position: 3,
      matchesBeforeCreation: 1,
    })
    expect(night.membersOf(String(created?.id))).toEqual([queued, two, three])
    expect(night.queue()).toEqual([four])
    expect(store.tables.vestSet).toEqual(vestSet)
    expect(body).toMatchObject({
      step: "ready",
      suggestion: { reason: "loser_leaves" },
      waitingTeams: [{ id: team(1) }],
      newTeam: null,
    })
  })

  it("formed during the first match, it counts for the tiebreak", async () => {
    ;({ teamIds } = night.drawTeams({}, 2))
    night.enqueue(["Two", "Three"])
    const { body } = await night.send("mila", "POST", "/matches", {
      teamAId: team(0),
      teamBId: team(1),
    })
    expect((await form(BLUE)).status).toBe(200)

    const end = await night.send("ana", "POST", `/matches/${body.id}/finish`)

    expect(end.body.status).toBe("awaiting_tiebreak")
    expect(await read()).toMatchObject({ step: "tiebreak", suggestion: null })
    await night.send("mila", "POST", `/matches/${body.id}/tiebreak`, {
      action: "advance",
      teamId: team(0),
    })
    expect(await read()).toMatchObject({
      step: "ready",
      waitingTeams: [{ id: team(1) }],
    })
  })

  it("a repeated request forms nothing, and two operators form a single team", async () => {
    await played({ maxTeams: 6 })
    night.enqueue(["Two", "Three", "Four", "Five", "Six"])

    const answers = await Promise.all([form(BLUE), form(BLACK, 3, "ana")])

    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409])
    expect(answers.find(({ status }) => status === 409)?.body).toEqual({
      code: "team_already_formed",
      message: "Outra pessoa já formou esse time.",
    })
    const saved = structuredClone(store.tables)
    const [first, second] = [await form(BLUE), await form(BLACK)]
    expect([first.status, second.status].toSorted()).toEqual([200, 409])
    expect(store.tables).toEqual(saved)
  })

  it("refuses a color that looks like the one of another team", async () => {
    await played()
    night.enqueue(["Two", "Three"])
    for (const vest of [
      { name: "vermelho ", hex: "#123456" },
      { name: "Sangue", hex: "#d93636" },
    ]) {
      await expectRefused(() => form(vest), 409, {
        code: "vest_already_taken",
        message: "Essa cor já é do Time Vermelho.",
      })
    }
  })

  it("does not count who cannot play in the size of the queue", async () => {
    await played()
    night.enqueue(["Two"])
    night.enqueue(["Hurt"], { registration: "injured" })
    night.enqueue(["Gone"], { registration: "inactive" })
    expect((await read()).newTeam).toBeNull()
    await expectRefused(form, 409, {
      code: "queue_too_short",
      message: "A fila ainda não completa um time.",
    })
  })

  it("undoes the team when a write fails", async () => {
    await played()
    night.enqueue(["Two", "Three"])
    store.failOn = "joinTeam"
    await expectRefused(form, 500, {})
  })
})
