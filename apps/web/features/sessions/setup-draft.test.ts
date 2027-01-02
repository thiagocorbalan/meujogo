import { describe, expect, test } from "vitest"
import type { Session } from "@meujogo/shared"
import {
  changeVest,
  chooseFormat,
  chooseGoalkeeper,
  chooseTeam,
  draftOf,
  errorsByPlace,
  goalkeeperOptions,
  goalNews,
  hasChanges,
  missingInMatch,
  NO_EDITS,
  requestOf,
  standingEdits,
  takenVests,
  undoesGoal,
  withoutTakenVests,
  type DrawnSession,
  type SetupEdits,
} from "./setup-draft"
import { identityOf, sessionOf, sessionTeamsOf, setupOf } from "./test-support"

const marcao = identityOf("Marcão", { position: "goalkeeper" })
const juninho = identityOf("Juninho", { position: "goalkeeper" })
const beto = identityOf("Beto", { position: "goalkeeper" })
const ana = identityOf("Ana")
const caio = identityOf("Caio")
const enzo = identityOf("Enzo")
const teams = sessionTeamsOf([ana], [caio], [enzo])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
const saved = { teamAId: yellow, teamBId: red }
const blue = { name: "Azul", hex: "#2F6FD6" }
const inGoal = (slot: { side: "a" | "b" } | { teamId: string }, player = marcao) => ({
  slot,
  player,
  replacement: null,
  isImprovised: false,
})

function gameOf(setup: Parameters<typeof setupOf>[0] = {}, goalkeeperMode: Session["config"]["goalkeeperMode"] = "fixed") {
  const base = sessionOf({ status: "drawn", teams, setup: setupOf(setup) })
  return { ...base, config: { ...base.config, goalkeeperMode } } as DrawnSession
}

const namesOf = (game: DrawnSession, edits: SetupEdits) =>
  draftOf(game, edits).goals.map(({ choice }) => choice?.player.name ?? null)

describe("the vests", () => {
  test("only the teams that change color are sent, and the name follows the color", () => {
    const game = gameOf()
    const edits = changeVest(NO_EDITS, red, { ...blue, addToVenue: true })

    expect(draftOf(game, edits).teams.map(({ name }) => name)).toEqual(["Time Amarelo", "Time Azul", "Time Preto"])
    expect(requestOf(game, edits).vests).toEqual([{ teamId: red, ...blue, addToVenue: true }])
  })

  test("back to the color it had, there is nothing to save", () => {
    const edits = changeVest(changeVest(NO_EDITS, red, { ...blue, addToVenue: false }), red, {
      name: "Vermelho",
      hex: "#D93636",
      addToVenue: false,
    })

    expect(requestOf(gameOf(), edits).vests).toEqual([])
    expect(hasChanges(gameOf(), edits)).toBe(false)
  })

  test("a color that another device gave to another team is given up, and the other choices stay", () => {
    const edits = changeVest(changeVest(NO_EDITS, yellow, { ...blue, addToVenue: false }), black, {
      name: "Verde",
      hex: "#2E9E4F",
      addToVenue: false,
    })
    const game = gameOf()
    const reloaded = {
      ...game,
      teams: game.teams.map((team) =>
        team.id === red ? { ...team, name: "Time azul", colorName: "azul", colorHex: "#0000FF" } : team
      ),
    }

    expect(draftOf(reloaded, edits).teams.map(({ name }) => name)).toEqual(["Time Amarelo", "Time azul", "Time Verde"])
    expect(takenVests(game, edits)).toEqual({})
    expect(takenVests(reloaded, edits)).toEqual({ [yellow]: "Time azul" })
    expect(withoutTakenVests(reloaded, edits).vests).toEqual({ [black]: edits.vests[black] })
  })

  test("two teams can trade colors", () => {
    const edits = changeVest(
      changeVest(NO_EDITS, yellow, { name: "Vermelho", hex: "#D93636", addToVenue: false }),
      red,
      { name: "Amarelo", hex: "#F2C200", addToVenue: false }
    )

    expect(requestOf(gameOf(), edits).vests.map(({ name }) => name)).toEqual(["Vermelho", "Amarelo"])
  })
})

describe("the goals (RN-050)", () => {
  test.each([
    ["fixed", ["a", "b"]],
    ["per_team", [yellow, red, black]],
    ["none", []],
  ] as const)("with %s", (mode, keys) => {
    expect(draftOf(gameOf({}, mode), NO_EDITS).goals.map(({ key }) => key)).toEqual(keys)
  })

  test("offers who is confirmed, and nobody who is in another goal", () => {
    const game = gameOf({ goalkeepers: [inGoal({ side: "a" })], availableGoalkeepers: [juninho, beto] })
    const optionsOf = (edits: SetupEdits, key: string) =>
      goalkeeperOptions(game, draftOf(game, edits), key).map(({ player }) => player.name)

    expect(optionsOf(NO_EDITS, "a")).toEqual(["Beto", "Juninho", "Marcão"])
    expect(optionsOf(NO_EDITS, "b")).toEqual(["Beto", "Juninho"])
    expect(optionsOf(chooseGoalkeeper(NO_EDITS, "a", null), "b")).toEqual(["Beto", "Juninho", "Marcão"])
  })

  test("saving something else keeps who was improvised, with who takes the line", () => {
    const improvised = { slot: { side: "a" as const }, player: ana, replacement: enzo, isImprovised: true }
    const game = gameOf({ goalkeepers: [improvised], availableGoalkeepers: [juninho], firstMatch: saved })
    const edits = changeVest(NO_EDITS, red, { ...blue, addToVenue: false })

    expect(requestOf(game, edits).goalkeepers).toEqual([
      { slot: { side: "a" }, playerId: ana.id, replacementPlayerId: enzo.id },
    ])
    expect(goalkeeperOptions(game, draftOf(game, edits), "b").map(({ player }) => player.name)).toEqual(["Juninho"])
    const without = chooseGoalkeeper(edits, "a", null)
    expect(goalkeeperOptions(game, draftOf(game, without), "a")).toContainEqual({ player: ana, replacement: enzo })
  })
})

describe("the 1st match", () => {
  const goalkeepers = [inGoal({ side: "a" }, marcao), inGoal({ side: "b" }, juninho)]

  test("trading the teams trades the goalkeepers of the sides, even one tap at a time", () => {
    const game = gameOf({ goalkeepers, firstMatch: saved })
    const removed = chooseTeam(game, NO_EDITS, "a", null)
    const half = chooseTeam(game, removed, "b", yellow)
    const traded = chooseTeam(game, half, "a", red)

    expect(namesOf(game, half)).toEqual(["Marcão", "Juninho"])
    expect(namesOf(game, traded)).toEqual(["Juninho", "Marcão"])
    expect(requestOf(game, traded).firstMatch).toEqual({ teamAId: red, teamBId: yellow })
    const back = chooseTeam(game, chooseTeam(game, chooseTeam(game, traded, "a", null), "b", red), "a", yellow)
    expect(namesOf(game, back)).toEqual(["Marcão", "Juninho"])
    expect(hasChanges(game, back)).toBe(false)
  })

  test("another team in the match leaves the goalkeepers on their sides", () => {
    const game = gameOf({ goalkeepers, firstMatch: saved })

    expect(namesOf(game, chooseTeam(game, NO_EDITS, "b", black))).toEqual(["Marcão", "Juninho"])
  })

  test("with a goalkeeper per team, each one stays with the team", () => {
    const game = gameOf({ goalkeepers: [inGoal({ teamId: yellow })], firstMatch: saved }, "per_team")
    const traded = chooseTeam(game, chooseTeam(game, chooseTeam(game, NO_EDITS, "a", null), "b", yellow), "a", red)

    expect(namesOf(game, traded)).toEqual(["Marcão", null, null])
  })

  const improvisedIn = (slot: { side: "a" | "b" } | { teamId: string }, player: typeof ana, replacement: typeof ana | null) => ({
    slot,
    player,
    replacement,
    isImprovised: true,
  })
  const gil = identityOf("Gil")

  test.each([
    ["the field player whose team left", improvisedIn({ side: "a" }, ana, gil), "a", black, "Time Preto ficou sem goleiro."],
    ["the guest whose team plays now", improvisedIn({ side: "a" }, enzo, null), "a", black, "Time Preto ficou sem goleiro."],
    ["the guest whose team plays on the other side", improvisedIn({ side: "a" }, enzo, null), "b", black, "Time Amarelo ficou sem goleiro."],
    ["the field player whose replacement plays now", improvisedIn({ side: "a" }, ana, enzo), "b", black, "Time Amarelo ficou sem goleiro."],
  ] as const)("another team empties the goal of %s", (_, improvised, side, teamId, news) => {
    const game = gameOf({ goalkeepers: [improvised, inGoal({ side: "b" }, juninho)], firstMatch: saved })
    const half = chooseTeam(game, NO_EDITS, side, null)
    const edits = chooseTeam(game, half, side, teamId)

    expect(namesOf(game, half)).toEqual([improvised.player.name, "Juninho"])
    expect(namesOf(game, edits)).toEqual([null, "Juninho"])
    expect(requestOf(game, edits).goalkeepers).toEqual([{ slot: { side: "b" }, playerId: juninho.id }])
    expect(goalNews(draftOf(game, half), draftOf(game, edits))).toBe(news)
    expect(goalkeeperOptions(game, draftOf(game, edits), "a").map(({ player }) => player.name)).toEqual([])
  })

  test("who was improvised comes back when the change of team is undone", () => {
    const game = gameOf({ goalkeepers: [improvisedIn({ side: "a" }, ana, gil)], firstMatch: saved })
    const changed = chooseTeam(game, NO_EDITS, "a", black)
    const undone = chooseTeam(game, changed, "a", yellow)

    expect(namesOf(game, changed)).toEqual([null, null])
    expect(namesOf(game, undone)).toEqual(["Ana", null])
    expect(hasChanges(game, undone)).toBe(false)
  })

  test("who another device improvised for the saved match is not in the goal of the one chosen here", () => {
    const edits = chooseTeam(gameOf({ firstMatch: saved }), NO_EDITS, "a", black)
    const reloaded = gameOf({ goalkeepers: [improvisedIn({ side: "a" }, ana, gil)], firstMatch: saved })

    expect(namesOf(reloaded, edits)).toEqual([null, null])
    expect(requestOf(reloaded, edits).goalkeepers).toEqual([])
  })

  test("after the trade, who was improvised is offered where the team is now, and is in one goal only", () => {
    const game = gameOf({ goalkeepers: [improvisedIn({ side: "a" }, ana, gil)], firstMatch: saved })
    const optionsOf = (edits: SetupEdits, key: string) =>
      goalkeeperOptions(game, draftOf(game, edits), key).map(({ player }) => player.name)
    const half = chooseTeam(game, chooseTeam(game, NO_EDITS, "a", null), "b", yellow)
    const without = chooseGoalkeeper(chooseTeam(game, half, "a", red), "b", null)
    expect(optionsOf(without, "a")).toEqual([])
    expect(optionsOf(without, "b")).toEqual(["Ana"])

    const elsewhere = chooseTeam(game, chooseTeam(game, chooseTeam(game, NO_EDITS, "a", black), "b", yellow), "a", black)
    expect(optionsOf(elsewhere, "b")).toEqual(["Ana"])
    const again = chooseGoalkeeper(elsewhere, "b", { player: ana, replacement: gil })
    expect(namesOf(game, chooseTeam(game, again, "a", null))).toEqual([null, "Ana"])
  })

  test("the improvised one that still holds stays", () => {
    const game = gameOf({ goalkeepers: [improvisedIn({ side: "a" }, ana, gil)], firstMatch: saved })
    const edits = chooseTeam(game, NO_EDITS, "b", black)

    expect(namesOf(game, edits)).toEqual(["Ana", null])
    expect(goalNews(draftOf(game, NO_EDITS), draftOf(game, edits))).toBe("")
  })

  test("trading the teams takes the improvised ones along", () => {
    const goalkeepers = [improvisedIn({ side: "a" }, ana, gil), improvisedIn({ side: "b" }, enzo, null)]
    const game = gameOf({ goalkeepers, firstMatch: saved })
    const half = chooseTeam(game, chooseTeam(game, NO_EDITS, "a", null), "b", yellow)
    const edits = chooseTeam(game, half, "a", red)

    expect(namesOf(game, edits)).toEqual(["Enzo", "Ana"])
    expect(requestOf(game, edits).goalkeepers[1]).toEqual({
      slot: { side: "b" },
      playerId: ana.id,
      replacementPlayerId: gil.id,
    })
    expect(goalNews(draftOf(game, half), draftOf(game, edits))).toBe("Os goleiros trocaram de lado com os times.")
  })

  test("with a goalkeeper per team, the improvised one of a team that waits now leaves the goal", () => {
    const goalkeepers = [improvisedIn({ teamId: yellow }, ana, gil), inGoal({ teamId: red }, juninho)]
    const game = gameOf({ goalkeepers, firstMatch: saved }, "per_team")
    const edits = chooseTeam(game, NO_EDITS, "a", black)

    expect(namesOf(game, edits)).toEqual([null, "Juninho", null])
    expect(goalNews(draftOf(game, NO_EDITS), draftOf(game, edits))).toBe("Time Amarelo ficou sem goleiro.")
  })

  test("is left out of the request until it has both teams", () => {
    expect(requestOf(gameOf(), chooseTeam(gameOf(), NO_EDITS, "a", yellow)).firstMatch).toBeUndefined()
  })

  test("a team that is no longer of the game leaves what was chosen", () => {
    const game = gameOf()
    const edits = chooseTeam(game, chooseTeam(game, NO_EDITS, "a", yellow), "b", red)
    const reloaded = { ...game, teams: game.teams.filter(({ id }) => id !== yellow) }

    expect(draftOf(reloaded, edits).match).toEqual({ teamAId: null, teamBId: red })
  })

  test("drawn again, the choices of the old teams go, and the ones of the sides stay", () => {
    const game = gameOf({ availableGoalkeepers: [marcao] })
    const vest = changeVest(NO_EDITS, yellow, { ...blue, addToVenue: false })
    const edits = chooseGoalkeeper(chooseTeam(game, vest, "a", yellow), "a", { player: marcao, replacement: null })
    const others = game.teams.map((team, index) => ({ ...team, id: `new-${String(index)}` }))
    const match = { teamAId: "new-1", teamBId: "new-0" }
    const reloaded = { ...game, teams: others, setup: { ...game.setup, firstMatch: match } }
    const standing = standingEdits(reloaded, edits)

    expect(standing).toEqual({ ...NO_EDITS, goals: { a: { player: marcao, replacement: null } } })
    expect(draftOf(reloaded, standing).match).toEqual(match)
    expect(standingEdits(game, edits)).toBe(edits)
  })

  test("drawn again, the choices of the goal of an old team go", () => {
    const game = gameOf({ availableGoalkeepers: [marcao] }, "per_team")
    const edits = chooseGoalkeeper(NO_EDITS, yellow, { player: marcao, replacement: null })

    expect(standingEdits({ ...game, teams: game.teams.slice(1) }, edits)).toEqual(NO_EDITS)
  })
})

describe("whether the choices undo who another device put in a goal", () => {
  const before = gameOf({ goalkeepers: [inGoal({ side: "a" }, marcao)], firstMatch: saved })
  const nowWith = (...goalkeepers: DrawnSession["setup"]["goalkeepers"]) => gameOf({ goalkeepers, firstMatch: saved })
  const withJuninho = nowWith(inGoal({ side: "a" }, juninho))
  const choose = (player: typeof marcao) => chooseGoalkeeper(NO_EDITS, "a", { player, replacement: null })
  const traded = chooseTeam(before, chooseTeam(before, chooseTeam(before, NO_EDITS, "a", null), "b", yellow), "a", red)

  test.each([
    ["nothing was chosen for the goals", changeVest(NO_EDITS, red, { ...blue, addToVenue: false }), withJuninho, false],
    ["somebody else was chosen for that goal", choose(beto), withJuninho, false],
    ["the choice was to leave it as it was", chooseGoalkeeper(choose(beto), "a", { player: marcao, replacement: null }), withJuninho, true],
    ["the same player was chosen for another goal", choose(juninho), nowWith(inGoal({ side: "a" }), inGoal({ side: "b" }, juninho)), true],
    ["the teams were traded, and the goalkeepers with them", traded, withJuninho, true],
    ["the teams were traded, and it is another device that left the goal empty", traded, nowWith(), true],
    ["the teams were traded, and nobody changed the goals", traded, before, false],
  ] as const)("when %s", (_, edits, now, isUndone) => {
    expect(undoesGoal(before, now, edits)).toBe(isUndone)
  })

  test("when they have no place in the match that was chosen", () => {
    const improvised = { slot: { side: "a" as const }, player: ana, replacement: identityOf("Gil"), isImprovised: true }

    expect(undoesGoal(before, nowWith(improvised), chooseTeam(before, NO_EDITS, "a", black))).toBe(true)
  })
})

describe("who is missing in the goal", () => {
  const none = { guestIds: [], fieldPlayerIds: [], replacementIds: [] }

  test("only of the teams of the 1st match, the Time A first", () => {
    const missingGoalkeepers = [black, red, yellow].map((teamId) => ({ slot: { teamId }, fallbacks: none }))
    const game = gameOf({ missingGoalkeepers, firstMatch: saved }, "per_team")

    expect(missingInMatch(game).map(({ team }) => team.name)).toEqual(["Time Amarelo", "Time Vermelho"])
  })

  test("the side B is of the Time B", () => {
    const game = gameOf({ missingGoalkeepers: [{ slot: { side: "b" }, fallbacks: none }], firstMatch: saved })

    expect(missingInMatch(game).map(({ key, team }) => [key, team.name])).toEqual([["b", "Time Vermelho"]])
  })

  test("nobody before the match is chosen", () => {
    expect(missingInMatch(gameOf({ missingGoalkeepers: [{ slot: { side: "b" }, fallbacks: none }] }))).toEqual([])
  })
})

describe("the refused fields", () => {
  const request = {
    vests: [{ teamId: red, ...blue, addToVenue: false }],
    goalkeepers: [{ slot: { side: "b" as const }, playerId: marcao.id }],
    matchFormat: "short" as const,
  }
  const none = { teamAId: null, teamBId: null }

  test("each one goes to its place on the screen", () => {
    const fields = {
      "vests.0.name": "Nome.",
      "goalkeepers.0.replacementPlayerId": "Goleiro.",
      "firstMatch.teamAId": "Time A.",
      "firstMatch.teamBId": "Time B.",
      other: "?",
    }

    expect(errorsByPlace(request, fields, none)).toEqual({
      vests: { [red]: "Nome." },
      goals: { b: "Goleiro." },
      sides: { a: "Time A.", b: "Time B." },
      other: "?",
    })
  })

  test.each([
    [none, { a: "Escolha." }],
    [{ teamAId: null, teamBId: red }, { a: "Escolha." }],
    [{ teamAId: yellow, teamBId: null }, { b: "Escolha." }],
  ])("the missing match is told on the first side without a team: %j", (match, sides) => {
    expect(errorsByPlace(request, { firstMatch: "Escolha." }, match).sides).toEqual(sides)
  })
})

describe("the format of the night", () => {
  const two = sessionTeamsOf([ana], [caio])
  const nightOf = (fields: Partial<Session> = {}) => ({ ...gameOf({ firstMatch: saved }), teams: two, ...fields }) as DrawnSession
  const ofSingle = { matchFormat: "single", plannedMatches: 1 } as const
  const drawnAgain = (count: number) => teams.slice(0, count).map((team, index) => ({ ...team, id: `66666666-6666-4666-8666-00000000000${String(index)}` }))

  test("is short until somebody chooses, and a change only when it is not the saved one", () => {
    const single = chooseFormat(nightOf(), NO_EDITS, "single")

    expect(draftOf(nightOf(), NO_EDITS).format).toEqual({ value: "short", plannedMatches: 6, durationMin: 10 })
    expect(draftOf(nightOf(), single).format).toEqual({ value: "single", plannedMatches: 1, durationMin: 75 })
    expect(hasChanges(nightOf(), single)).toBe(true)
    expect(hasChanges(nightOf(), chooseFormat(nightOf(), single, "short"))).toBe(false)
  })

  test("goes as it was saved with the changes of everything else", () => {
    const edits = changeVest(NO_EDITS, red, { ...blue, addToVenue: false })

    expect(requestOf(nightOf(ofSingle), edits).matchFormat).toBe("single")
    expect(requestOf(nightOf(), edits).matchFormat).toBe("short")
  })

  test("back to short, the number of matches is only known once it is saved", () => {
    const short = chooseFormat(nightOf(ofSingle), NO_EDITS, "short")

    expect(draftOf(nightOf(ofSingle), short).format).toEqual({ value: "short", plannedMatches: null, durationMin: 10 })
  })

  test("is not a choice with three teams, whatever was chosen before", () => {
    const single = chooseFormat(nightOf(), NO_EDITS, "single")
    const three = gameOf({ firstMatch: saved })

    expect(draftOf(three, single).format).toBeNull()
    expect(requestOf(three, single).matchFormat).toBe("short")
    expect(hasChanges(three, single)).toBe(false)
  })

  test.each([2, 3])("leaves with the teams that it was chosen for, when %i others are drawn", (count) => {
    const single = chooseFormat(nightOf(), NO_EDITS, "single")

    expect(standingEdits(nightOf(), single)).toBe(single)
    expect(standingEdits(nightOf({ teams: drawnAgain(count) }), single)).toEqual(NO_EDITS)
  })

  test("leaves when a third team joins the two, and does not come back with them", () => {
    const single = chooseFormat(nightOf(), NO_EDITS, "single")

    expect(standingEdits(nightOf({ teams }), single)).toEqual(NO_EDITS)
  })
})
