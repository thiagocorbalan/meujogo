import { describe, expect, test } from "vitest"
import type { Session } from "@meujogo/shared"
import {
  changeVest,
  chooseGoalkeeper,
  chooseTeam,
  draftOf,
  errorsByPlace,
  goalkeeperOptions,
  hasChanges,
  missingInMatch,
  NO_EDITS,
  requestOf,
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

  test("is left out of the request until it has both teams", () => {
    expect(requestOf(gameOf(), chooseTeam(gameOf(), NO_EDITS, "a", yellow)).firstMatch).toBeUndefined()
  })

  test("a team that is no longer of the game leaves what was chosen", () => {
    const game = gameOf()
    const edits = chooseTeam(game, chooseTeam(game, NO_EDITS, "a", yellow), "b", red)
    const reloaded = { ...game, teams: game.teams.filter(({ id }) => id !== yellow) }

    expect(draftOf(reloaded, edits).match).toEqual({ teamAId: null, teamBId: red })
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

test("each refused field goes to its place on the screen", () => {
  const request = {
    vests: [{ teamId: red, ...blue, addToVenue: false }],
    goalkeepers: [{ slot: { side: "b" as const }, playerId: marcao.id }],
  }

  expect(
    errorsByPlace(request, {
      "vests.0.name": "Nome.",
      "goalkeepers.0.replacementPlayerId": "Goleiro.",
      "firstMatch.teamBId": "Times.",
      other: "?",
    })
  ).toEqual({ vests: { [red]: "Nome." }, goals: { b: "Goleiro." }, match: "Times." })
})
