import {
  apiErrorSchema,
  sessionSchema,
  vestAlreadyTakenErrorSchema,
  type Session as SessionResponse,
  type Setup,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ACCOUNT_GAMES, type AccountGames } from "../../kernel/account-games.js"
import { PLAYER_GAMES, type PlayerGames } from "../../kernel/player-games.js"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
  type StoredPlayer,
} from "../../testing/sessions-night.js"
import type { SessionConfig } from "./domain/session.js"

const YELLOW = { name: "Amarelo", hex: "#F2C200" }
const RED = { name: "Vermelho", hex: "#D93636" }
const BLACK = { name: "Preto", hex: "#1C1426" }
const BLUE = { name: "Azul", hex: "#2F6FD6" }
const LIME = { name: "Lima", hex: "#AADD00" }

const TEAM_GONE = "Esse time não é mais deste jogo."
const CANNOT_KEEP = "Este jogador não pode ir para o gol agora."
const CANNOT_ENTER = "Este jogador não pode entrar na linha agora."

let night: SessionsNight
let store: InMemoryAttendance
let teamA: string
let teamB: string
let teamC: string
let keepers: string[]
let queued: string[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const send = (...args: Parameters<SessionsNight["send"]>) => night.send(...args)

function confirmed(extra: Partial<StoredPlayer> = {}): string {
  const id = night.register("Player", extra)
  night.answered(id, "confirmed")
  return id
}

/** Three teams of three, two goalkeepers and two in the queue. */
function drawn(config: Partial<SessionConfig> = {}): void {
  night.turnInto("drawn", config)
  const [first, second, third] = [YELLOW, RED, BLACK].map(
    ({ name, hex }, index) => {
      const id = night.newId()
      store.tables.teams.push({
        id,
        sessionId: TONIGHT,
        name: `Time ${name}`,
        colorName: name,
        colorHex: hex,
        position: index + 1,
      })
      for (let place = 0; place < 3; place++) {
        store.tables.members.push({
          groupId: "racha",
          sessionId: TONIGHT,
          teamId: id,
          playerId: confirmed(),
          leftAt: null,
        })
      }
      return id
    }
  )
  teamA = String(first)
  teamB = String(second)
  teamC = String(third)
  keepers = [
    confirmed({ position: "goalkeeper" }),
    confirmed({ position: "goalkeeper" }),
  ]
  queued = [1, 2].map((queuePosition) => {
    const id = night.register("Queued")
    night.answered(id, "queued", { queuePosition })
    return id
  })
}

const membersOf = (teamId: string) =>
  store.tables.members
    .filter((row) => row.teamId === teamId && row.leftAt === null)
    .map(({ playerId }) => playerId)
const memberOf = (teamId: string) => String(membersOf(teamId)[0])
const keeper = (index = 0) => String(keepers[index])
const waiting = (index = 0) => String(queued[index])

const setupOf = (extra: object = {}) => ({
  goalkeepers: [],
  firstMatch: { teamAId: teamA, teamBId: teamB },
  ...extra,
})
const put = (extra: object = {}, account = "mila") =>
  send(account, "PUT", "/setup", setupOf(extra))

async function save(
  extra: object = {},
  account = "mila"
): Promise<SessionResponse> {
  const { status, body } = await put(extra, account)
  expect(body).toMatchObject({ id: TONIGHT })
  expect(status).toBe(200)
  expect(sessionSchema.parse(body)).toEqual(body)
  return body
}

async function read(account = "pedro"): Promise<SessionResponse> {
  const { status, body } = await send(account, "GET", "")
  expect(status).toBe(200)
  expect(sessionSchema.parse(body)).toEqual(body)
  return body
}

async function readSetup(): Promise<Setup> {
  const { setup } = await read()
  if (!setup) throw new Error("No setup")
  return setup
}

const requestsOf = ({ goalkeepers }: Setup) =>
  goalkeepers.map(({ slot, player, replacement }) => ({
    slot,
    playerId: player.id,
    ...(replacement && { replacementPlayerId: replacement.id }),
  }))
const missingOf = ({ missingGoalkeepers }: Setup) =>
  missingGoalkeepers.map(({ slot }) => slot)
const namesOf = ({ teams }: SessionResponse) => teams.map(({ name }) => name)

/** Refused on a field, and nothing was written. */
async function expectInvalid(
  field: string,
  text: string,
  extra: object,
  account = "mila"
) {
  const before = structuredClone(store.tables)
  const { status, body } = await put(extra, account)
  expect({ status, body }).toEqual({
    status: 400,
    body: {
      code: "validation_failed",
      message: "Confira os campos e tente de novo.",
      details: { fields: { [field]: [text] } },
    },
  })
  expect(store.tables).toEqual(before)
}

describe("access to PUT /setup (RN-001, RN-002)", () => {
  it.each([
    [null, 401, "unauthenticated"],
    ["stranger", 404, "not_found"],
    ["pedro", 403, "forbidden"],
    ["mila", 200, undefined],
    ["ana", 200, undefined],
    ["olga", 200, undefined],
  ])("%s receives %i", async (account, status, code) => {
    drawn()
    const before = structuredClone(store.tables)

    const response = await send(account, "PUT", "/setup", setupOf())

    expect(response.status).toBe(status)
    expect(response.body.code).toBe(code)
    if (status !== 200) {
      expect(apiErrorSchema.parse(response.body)).toEqual(response.body)
      expect(store.tables).toEqual(before)
    }
  })

  it("answers the same 404 to a session of another group, unknown and malformed", async () => {
    drawn()
    night.schedule(ANOTHER_SESSION, { groupId: "other", status: "drawn" })
    const before = structuredClone(store.tables)
    const vests = [{ teamId: teamA, ...LIME, addToVenue: true }]
    const call = (sessionId: string) =>
      send("ana", "PUT", "/setup", setupOf({ vests }), { sessionId })

    const ofAnotherGroup = await call(ANOTHER_SESSION)

    expect(ofAnotherGroup).toMatchObject({
      status: 404,
      body: { code: "not_found" },
    })
    expect(await call(UNKNOWN_ID)).toEqual(ofAnotherGroup)
    expect(await call("1")).toEqual(ofAnotherGroup)
    expect(store.tables).toEqual(before)
  })

  it("looks at the role before the body and the session", async () => {
    for (const sessionId of [ANOTHER_SESSION, "1"]) {
      const { status } = await send("pedro", "PUT", "/setup", {}, { sessionId })
      expect(status).toBe(403)
    }
  })

  it("answers the same 404 to a player of another group and to an unknown one", async () => {
    drawn()
    const outsider = night.register("Outsider", {
      groupId: "other",
      position: "goalkeeper",
    })
    const before = structuredClone(store.tables)
    const asGoalkeeper = (playerId: string) =>
      put({ goalkeepers: [{ slot: { side: "a" }, playerId }] })
    const asReplacement = (replacementPlayerId: string) =>
      put({
        goalkeepers: [
          {
            slot: { side: "a" },
            playerId: memberOf(teamA),
            replacementPlayerId,
          },
        ],
      })

    const answers = [
      await asGoalkeeper(outsider),
      await asGoalkeeper(UNKNOWN_ID),
      await asReplacement(outsider),
      await asReplacement(UNKNOWN_ID),
    ]

    expect(answers[0]).toMatchObject({
      status: 404,
      body: { code: "not_found" },
    })
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(
      1
    )
    expect(store.tables).toEqual(before)
  })

  it("answers the same 400 to a team of another session and to an unknown one", async () => {
    drawn({ goalkeeperMode: "per_team" })
    const elsewhere = night.newId()
    store.tables.teams.push({
      id: elsewhere,
      sessionId: ANOTHER_SESSION,
      name: "Time Azul",
      colorName: "Azul",
      colorHex: BLUE.hex,
      position: 1,
    })

    for (const teamId of [elsewhere, UNKNOWN_ID]) {
      await expectInvalid("vests.0.teamId", TEAM_GONE, {
        vests: [{ teamId, ...BLUE }],
      })
      await expectInvalid("goalkeepers.0.slot", TEAM_GONE, {
        goalkeepers: [{ slot: { teamId }, playerId: keeper() }],
      })
      await expectInvalid("firstMatch.teamAId", TEAM_GONE, {
        firstMatch: { teamAId: teamId, teamBId: teamB },
      })
      await expectInvalid("firstMatch.teamBId", TEAM_GONE, {
        firstMatch: { teamAId: teamA, teamBId: teamId },
      })
    }
  })

  it("answers 400 to a bad body, and writes nothing", async () => {
    drawn()
    const before = structuredClone(store.tables)

    for (const body of [undefined, {}, [], setupOf({ goalkeepers: "x" })]) {
      expect(await send("ana", "PUT", "/setup", body)).toMatchObject({
        status: 400,
        body: { code: "validation_failed" },
      })
    }
    expect(store.tables).toEqual(before)
  })
})

describe("when the setup can change (RN-048, RN-051)", () => {
  it.each([
    ["preparing", "invalid_transition"],
    ["canceled", "invalid_transition"],
    ["in_progress", "goalkeepers_locked"],
    ["closed", "goalkeepers_locked"],
    ["voided", "goalkeepers_locked"],
  ] as const)(
    "is refused in a %s session, for the vests and the goalkeepers",
    async (status, code) => {
      drawn()
      night.turnInto(status)
      const before = structuredClone(store.tables)

      for (const extra of [
        { vests: [{ teamId: teamA, ...BLUE }] },
        { goalkeepers: [{ slot: { side: "a" }, playerId: keeper() }] },
        {},
      ]) {
        const { status: http, body } = await put(extra)
        expect(http).toBe(409)
        expect(body.code).toBe(code)
        if (code === "goalkeepers_locked") {
          expect(body.message).toBe(
            "A 1ª partida já começou. Coletes e goleiros estão definidos."
          )
        }
      }
      expect(store.tables).toEqual(before)
    }
  )

  it.each([
    "preparing",
    "in_progress",
    "closed",
    "canceled",
    "voided",
  ] as const)("a %s session has no setup", async (status) => {
    drawn()
    await save()
    night.turnInto(status)

    expect((await read()).setup).toBe(null)
  })
})

describe("the setup before it is saved", () => {
  it("has the vests, who can be in the goal, and nobody chosen", async () => {
    drawn()

    const setup = await readSetup()

    expect(setup.vestSet).toEqual(store.tables.vestSet)
    expect(setup.firstMatch).toBe(null)
    expect(setup.goalkeepers).toEqual([])
    expect(setup.availableGoalkeepers.map(({ id }) => id)).toEqual(keepers)
    const fallbacks = { guestIds: [], fieldPlayerIds: [], replacementIds: [] }
    expect(setup.missingGoalkeepers).toEqual([
      { slot: { side: "a" }, fallbacks },
      { slot: { side: "b" }, fallbacks },
    ])
  })
})

describe("the vests of the teams (RN-013, RN-048)", () => {
  it("changes the color, and the name goes along", async () => {
    drawn()

    const session = await save({ vests: [{ teamId: teamB, ...BLUE }] })

    expect(session.teams[1]).toMatchObject({
      id: teamB,
      name: "Time Azul",
      colorName: "Azul",
      colorHex: BLUE.hex,
    })
    expect(namesOf(await read())).toEqual([
      "Time Amarelo",
      "Time Azul",
      "Time Preto",
    ])
  })

  it("lets two teams trade their colors", async () => {
    drawn()

    const session = await save({
      vests: [
        { teamId: teamA, ...RED },
        { teamId: teamB, ...YELLOW },
      ],
    })

    expect(namesOf(session)).toEqual([
      "Time Vermelho",
      "Time Amarelo",
      "Time Preto",
    ])
  })

  it("accepts the color that the team already has", async () => {
    drawn()

    expect(
      namesOf(await save({ vests: [{ teamId: teamA, ...YELLOW }] }))[0]
    ).toBe("Time Amarelo")
  })

  it.each([
    ["the color", { name: "Carvão", hex: BLACK.hex }],
    ["the name of the color", { name: " PRETO", hex: BLUE.hex }],
  ])("refuses %s of another team, and names that team", async (_what, vest) => {
    drawn()
    const before = structuredClone(store.tables)

    const { status, body } = await put({ vests: [{ teamId: teamA, ...vest }] })

    expect(status).toBe(409)
    expect(vestAlreadyTakenErrorSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      code: "vest_already_taken",
      message: "Essa cor já é do Time Preto.",
      details: { teamName: "Time Preto" },
    })
    expect(store.tables).toEqual(before)
  })

  it("refuses the same color for two teams of the request", async () => {
    drawn()

    expect(
      await put({
        vests: [
          { teamId: teamA, ...BLUE },
          { teamId: teamB, ...BLUE },
        ],
      })
    ).toMatchObject({ status: 409, body: { code: "vest_already_taken" } })
  })

  it("gives a disputed color to a single device", async () => {
    drawn()

    const answers = await Promise.all([
      put({ vests: [{ teamId: teamA, ...BLUE }] }, "mila"),
      put({ vests: [{ teamId: teamB, ...BLUE }] }, "ana"),
    ])

    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409])
    expect(answers.find(({ status }) => status === 409)?.body).toMatchObject({
      code: "vest_already_taken",
      details: { teamName: "Time Azul" },
    })
    expect(
      store.tables.teams.filter(({ colorHex }) => colorHex === BLUE.hex)
    ).toHaveLength(1)
  })

  it("keeps the color that another device gave to a team that does not come", async () => {
    drawn()
    await save({ vests: [{ teamId: teamA, ...BLUE }] }, "ana")

    expect(
      namesOf(await save({ vests: [{ teamId: teamB, ...LIME }] }))
    ).toEqual(["Time Azul", "Time Lima", "Time Preto"])
  })

  it("does not make the drawn teams old", async () => {
    drawn()
    const lineup = {
      teams: [teamA, teamB, teamC].map(membersOf),
      queue: queued,
    }
    const opened = await send("mila", "POST", "/draw/preview", {
      mode: "random",
      keepTeams: true,
      ...lineup,
    })
    expect(opened.status).toBe(200)

    const { teams, queue } = await save({ vests: [{ teamId: teamA, ...BLUE }] })

    expect(teams.map(({ id }) => id)).toEqual([teamA, teamB, teamC])
    expect(queue.map(({ id }) => id)).toEqual(queued)
    const saved = await send("mila", "PUT", "/draw", {
      ...lineup,
      attendanceVersion: opened.body.attendanceVersion,
    })
    expect(saved.status).toBe(200)
  })

  it("keeps the color and the name when the venue changes later", async () => {
    drawn()
    await save({ vests: [{ teamId: teamA, ...LIME, addToVenue: true }] }, "ana")

    store.tables.vestSet = [{ ...BLUE, isDefault: true }]

    const session = await read()
    expect(namesOf(session)).toEqual([
      "Time Lima",
      "Time Vermelho",
      "Time Preto",
    ])
    expect(session.setup?.vestSet).toEqual([{ ...BLUE, isDefault: true }])
  })
})

describe("a new color (RN-013, UC-10 A2)", () => {
  const newVest = (extra: object = {}) => ({
    vests: [{ teamId: teamA, ...LIME, ...extra }],
  })

  it.each(["ana", "olga"])(
    "%s keeps it as an extra of the venue, once",
    async (account) => {
      drawn()
      const before = store.tables.vestSet

      const { setup } = await save(newVest({ addToVenue: true }), account)
      await save(newVest({ addToVenue: true }), account)

      const vestSet = [...before, { ...LIME, isDefault: false }]
      expect(setup?.vestSet).toEqual(vestSet)
      expect(store.tables.vestSet).toEqual(vestSet)
    }
  )

  it.each(["mila", "ana"])(
    "%s uses it only in the session, without asking for the venue",
    async (account) => {
      drawn()
      const before = structuredClone(store.tables.vestSet)

      expect(namesOf(await save(newVest(), account))[0]).toBe("Time Lima")
      expect(store.tables.vestSet).toEqual(before)
    }
  )

  it("is refused to a moderator who asks for the venue, and nothing is written", async () => {
    drawn()
    const before = structuredClone(store.tables)

    const response = await put(newVest({ addToVenue: true }), "mila")

    expect(response).toMatchObject({ status: 403, body: { code: "forbidden" } })
    expect(store.tables).toEqual(before)
  })

  it("is refused when the venue has another color with the name", async () => {
    drawn()
    store.tables.vestSet.push({
      name: "lima",
      hex: "#BBEE11",
      isDefault: false,
    })

    await expectInvalid(
      "vests.0.name",
      "A quadra já tem uma cor com esse nome.",
      newVest({ addToVenue: true }),
      "ana"
    )
  })

  it("is refused when the venue is full", async () => {
    drawn()
    store.tables.vestSet = Array.from({ length: 30 }, (_, index) => ({
      name: `Cor ${index}`,
      hex: `#0000${String(index).padStart(2, "0")}`,
      isDefault: true,
    }))

    await expectInvalid(
      "vests.0.addToVenue",
      "A quadra já tem 30 cores, o máximo.",
      newVest({ addToVenue: true }),
      "ana"
    )
  })

  it("fails as a whole when the setup is not written", async () => {
    drawn()
    const before = structuredClone(store.tables)
    store.failOn = "saveSetup"

    const response = await put(newVest({ addToVenue: true }), "ana")

    expect(response.status).toBe(500)
    expect(store.tables).toEqual(before)
  })
})

describe("a refusal after the venue has changed (RN-013)", () => {
  it("undoes the color that was already kept, the vests and the setup", async () => {
    drawn()
    store.tables.vestSet.push({ ...BLUE, isDefault: false })

    await expectInvalid(
      "vests.1.name",
      "A quadra já tem uma cor com esse nome.",
      {
        vests: [
          { teamId: teamA, ...LIME, addToVenue: true },
          { teamId: teamB, name: BLUE.name, hex: "#0000FF", addToVenue: true },
        ],
      },
      "ana"
    )
  })
})

describe("the goalkeepers (RN-050, UC-10)", () => {
  it("fixed: one per side", async () => {
    drawn()
    const goalkeepers = [
      { slot: { side: "a" }, playerId: keeper(0) },
      { slot: { side: "b" }, playerId: keeper(1) },
    ]

    const { setup } = await save({ goalkeepers })

    expect(setup && requestsOf(setup)).toEqual(goalkeepers)
    expect(setup).toMatchObject({
      goalkeepers: [{ isImprovised: false }, { isImprovised: false }],
      missingGoalkeepers: [],
      availableGoalkeepers: [],
    })
    expect(await readSetup()).toEqual(setup)
  })

  it("per team: one for each, also for the team that waits", async () => {
    drawn({ goalkeeperMode: "per_team" })
    const goalkeepers = [
      { slot: { teamId: teamA }, playerId: keeper(0) },
      { slot: { teamId: teamC }, playerId: keeper(1) },
    ]

    const { setup } = await save({ goalkeepers })

    expect(setup && requestsOf(setup)).toEqual(goalkeepers)
    expect(setup && missingOf(setup)).toEqual([{ teamId: teamB }])
  })

  it("none: nobody, and nothing is missing", async () => {
    drawn({ goalkeeperMode: "none" })

    const { setup } = await save()

    expect(setup).toMatchObject({
      goalkeepers: [],
      missingGoalkeepers: [],
      availableGoalkeepers: [],
    })
    await expectInvalid(
      "goalkeepers.0.slot",
      "Este jogo não tem goleiro fixo.",
      { goalkeepers: [{ slot: { side: "a" }, playerId: keeper() }] }
    )
  })

  it("refuses a goal of another strategy", async () => {
    drawn()
    await expectInvalid("goalkeepers.0.slot", "Este gol não é deste jogo.", {
      goalkeepers: [{ slot: { teamId: teamA }, playerId: keeper() }],
    })

    night.turnInto("drawn", { goalkeeperMode: "per_team" })
    await expectInvalid("goalkeepers.0.slot", "Este gol não é deste jogo.", {
      goalkeepers: [{ slot: { side: "a" }, playerId: keeper() }],
    })
  })

  it("replaces the whole choice, and repeating it changes nothing", async () => {
    drawn()
    await save({
      goalkeepers: [{ slot: { side: "a" }, playerId: keeper(0) }],
    })
    const swapped = {
      goalkeepers: [{ slot: { side: "b" }, playerId: keeper(0) }],
      firstMatch: { teamAId: teamC, teamBId: teamA },
    }

    const first = await save(swapped)
    const second = await save(swapped)

    expect(second).toEqual(first)
    expect(first.setup?.firstMatch).toEqual(swapped.firstMatch)
    expect(first.setup && requestsOf(first.setup)).toEqual(swapped.goalkeepers)
  })

  it("shows nobody's attributes nor account (RN-216)", async () => {
    drawn()

    const session = await save({
      goalkeepers: [{ slot: { side: "a" }, playerId: keeper() }],
    })

    for (const field of ["skill", "pace", "fieldPosition", "userId"]) {
      expect(JSON.stringify(session)).not.toContain(`"${field}"`)
    }
  })

  it("accepts teams that are short or empty", async () => {
    drawn()
    store.tables.members = store.tables.members.filter(
      ({ teamId }) => teamId !== teamA
    )

    expect((await save()).setup?.firstMatch?.teamAId).toBe(teamA)
  })
})

describe("a missing goalkeeper (RN-053)", () => {
  it("is not an error, and comes with who can solve it", async () => {
    drawn()

    const { setup } = await save({
      goalkeepers: [{ slot: { side: "a" }, playerId: keeper(0) }],
    })

    expect(setup?.missingGoalkeepers).toEqual([
      {
        slot: { side: "b" },
        fallbacks: {
          guestIds: membersOf(teamC),
          fieldPlayerIds: membersOf(teamB),
          replacementIds: [...membersOf(teamC), ...queued],
        },
      },
    ])
    expect(setup?.availableGoalkeepers.map(({ id }) => id)).toEqual([keeper(1)])
  })

  it("per team: has no way out for the team that waits", async () => {
    drawn({ goalkeeperMode: "per_team" })

    const { setup } = await save()

    expect(setup?.missingGoalkeepers[2]).toEqual({
      slot: { teamId: teamC },
      fallbacks: { guestIds: [], fieldPlayerIds: [], replacementIds: [] },
    })
  })

  it.each(["mila", "ana"])(
    "%s calls a guest of the team that waits",
    async (account) => {
      drawn()
      const guest = memberOf(teamC)

      const { setup } = await save(
        { goalkeepers: [{ slot: { side: "b" }, playerId: guest }] },
        account
      )

      expect(setup?.goalkeepers).toMatchObject([
        { player: { id: guest }, replacement: null, isImprovised: true },
      ])
    }
  )

  it("takes a field player to the goal, with someone in the line", async () => {
    drawn()
    const goalkeepers = [
      {
        slot: { side: "a" },
        playerId: memberOf(teamA),
        replacementPlayerId: waiting(),
      },
    ]

    const { setup } = await save({ goalkeepers })

    expect(setup && requestsOf(setup)).toEqual(goalkeepers)
    expect(setup?.goalkeepers[0]?.isImprovised).toBe(true)
  })

  it("refuses a guest of a team on the field", async () => {
    drawn()

    await expectInvalid("goalkeepers.0.playerId", CANNOT_KEEP, {
      goalkeepers: [{ slot: { side: "a" }, playerId: memberOf(teamB) }],
    })
  })

  it("names the goal that is wrong", async () => {
    drawn()

    await expectInvalid("goalkeepers.1.playerId", CANNOT_KEEP, {
      goalkeepers: [
        { slot: { side: "b" }, playerId: keeper() },
        { slot: { side: "a" }, playerId: waiting() },
      ],
    })
  })

  it("refuses a guest whose team goes to the field in another first match", async () => {
    drawn()
    const goalkeepers = [{ slot: { side: "a" }, playerId: memberOf(teamC) }]
    await save({ goalkeepers })

    await expectInvalid("goalkeepers.0.playerId", CANNOT_KEEP, {
      goalkeepers,
      firstMatch: { teamAId: teamB, teamBId: teamC },
    })
  })

  it("refuses a replacement whose team goes to the field in another first match", async () => {
    drawn()
    const goalkeepers = [
      {
        slot: { side: "a" },
        playerId: memberOf(teamA),
        replacementPlayerId: memberOf(teamC),
      },
    ]
    await save({ goalkeepers })

    await expectInvalid("goalkeepers.0.replacementPlayerId", CANNOT_ENTER, {
      goalkeepers,
      firstMatch: { teamAId: teamA, teamBId: teamC },
    })
  })

  it("per team: does not offer the goalkeeper of the team that waits", async () => {
    drawn({ goalkeeperMode: "per_team" })

    const { setup } = await save({
      goalkeepers: [{ slot: { teamId: teamC }, playerId: keeper(0) }],
    })

    const [ofTeamA] = setup?.missingGoalkeepers ?? []
    expect(ofTeamA?.slot).toEqual({ teamId: teamA })
    expect(ofTeamA?.fallbacks.guestIds).toEqual(membersOf(teamC))
    expect(setup?.availableGoalkeepers.map(({ id }) => id)).toEqual([keeper(1)])
  })

  it("refuses a swap without someone who waits", async () => {
    drawn()
    const swap = (replacementPlayerId?: string) => ({
      goalkeepers: [
        {
          slot: { side: "a" },
          playerId: memberOf(teamA),
          ...(replacementPlayerId && { replacementPlayerId }),
        },
      ],
    })
    const field = "goalkeepers.0.replacementPlayerId"

    await expectInvalid(
      field,
      "Escolha quem entra na linha no lugar dele.",
      swap()
    )
    await expectInvalid(field, CANNOT_ENTER, swap(memberOf(teamB)))
    await expectInvalid(field, CANNOT_ENTER, swap(keeper()))
  })
})

describe("a setup that grew old", () => {
  const mark = (playerId: string, status: string) =>
    send("mila", "PUT", `/attendance/${playerId}`, { status })
  const statusChanged = (playerId: string) =>
    night.app.get<PlayerGames>(PLAYER_GAMES, { strict: false }).statusChanged({
      groupId: "racha",
      playerId,
      status: "inactive",
      changedBy: "ana",
    })
  const register = (playerId: string, change: Partial<StoredPlayer>) => {
    store.tables.players = store.tables.players.map((player) =>
      player.id === playerId ? { ...player, ...change } : player
    )
  }

  async function saveBoth(): Promise<void> {
    await save({
      goalkeepers: [
        { slot: { side: "a" }, playerId: keeper(0) },
        {
          slot: { side: "b" },
          playerId: memberOf(teamB),
          replacementPlayerId: waiting(),
        },
      ],
    })
  }

  /** The other goal keeps its goalkeeper. */
  async function expectOnlyMissing(side: "a" | "b") {
    const setup = await readSetup()
    expect(missingOf(setup)).toEqual([{ side }])
    expect(setup.goalkeepers.map(({ slot }) => slot)).toEqual([
      { side: side === "a" ? "b" : "a" },
    ])
  }

  beforeEach(async () => {
    drawn()
    await saveBoth()
  })

  it.each(["declined", "injured"])("the goalkeeper is %s", async (status) => {
    expect((await mark(keeper(0), status)).status).toBe(200)
    await expectOnlyMissing("a")
  })

  it.each(["declined", "injured"])(
    "the field player in the goal is %s",
    async (status) => {
      expect((await mark(memberOf(teamB), status)).status).toBe(200)
      await expectOnlyMissing("b")
    }
  )

  it.each(["declined", "injured"])(
    "who would take the line is %s",
    async (status) => {
      expect((await mark(waiting(), status)).status).toBe(200)
      await expectOnlyMissing("b")
    }
  )

  it("who would take the line is promoted to a team on the field", async () => {
    await mark(String(membersOf(teamA)[1]), "declined")

    const { status } = await send("mila", "POST", "/queue/promote", {
      playerId: waiting(),
      teamId: teamA,
    })

    expect(status).toBe(200)
    await expectOnlyMissing("b")
  })

  it("the goalkeeper becomes an outfield player", async () => {
    register(keeper(0), { position: "outfield" })

    await expectOnlyMissing("a")
  })

  it("the goalkeeper leaves the group", async () => {
    await statusChanged(keeper(0))
    register(keeper(0), { registration: "inactive" })

    await expectOnlyMissing("a")
  })

  it.each([
    ["the goalkeeper", () => keeper(0), "b"],
    ["the field player in the goal", () => memberOf(teamB), "a"],
    ["who would take the line", () => waiting(), "a"],
  ] as const)(
    "%s is inactivated: nothing of the setup keeps the player in the group",
    async (_who, playerOf, sideLeft) => {
      await statusChanged(playerOf())

      const [saved] = store.tables.setups
      expect(saved?.goalkeepers.map(({ slot }) => slot)).toEqual([
        { side: sideLeft },
      ])
    }
  )

  it("the goalkeeper deletes the account", async () => {
    register(keeper(0), { userId: "gone" })
    const games = night.app.get<AccountGames>(ACCOUNT_GAMES, { strict: false })
    await store.run(() => games.cancelAttendance("gone"))
    register(keeper(0), { userId: null, registration: "inactive" })

    await expectOnlyMissing("a")
  })

  it("can be saved again without who left, but not with them", async () => {
    await mark(keeper(0), "declined")

    await expectInvalid("goalkeepers.0.playerId", CANNOT_KEEP, {
      goalkeepers: [{ slot: { side: "a" }, playerId: keeper(0) }],
    })
    await save({
      goalkeepers: [{ slot: { side: "a" }, playerId: keeper(1) }],
    })
    await expectOnlyMissing("b")
  })

  it("the session is opened again: the setup goes away", async () => {
    expect((await send("mila", "POST", "/reopen")).body.setup).toBe(null)
    expect(store.tables.setups).toEqual([])
  })

  it("the teams are saved again: the setup starts over", async () => {
    const opened = await send("mila", "POST", "/draw/preview", {
      mode: "random",
    })
    const { teams, queue, attendanceVersion } = opened.body
    const idsOf = (players: { id: string }[]) => players.map(({ id }) => id)

    const { status, body } = await send("mila", "PUT", "/draw", {
      teams: teams.map(({ players }: { players: { id: string }[] }) =>
        idsOf(players)
      ),
      queue: idsOf(queue),
      attendanceVersion,
    })

    expect(status).toBe(200)
    expect(body.setup).toMatchObject({ firstMatch: null, goalkeepers: [] })
  })

  it("the teams change between the two reads: nothing is chosen, and nothing fails", async () => {
    const [saved] = store.tables.setups
    if (!saved) throw new Error("No setup")
    store.tables.setups = [
      { ...saved, firstMatch: { teamAId: UNKNOWN_ID, teamBId: teamB } },
    ]

    expect(await readSetup()).toMatchObject({
      firstMatch: null,
      goalkeepers: [],
      missingGoalkeepers: [{ slot: { side: "a" } }, { slot: { side: "b" } }],
    })
  })
})
