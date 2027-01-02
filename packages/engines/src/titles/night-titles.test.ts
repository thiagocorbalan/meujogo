import { describe, expect, it } from "vitest"
import type { PlayerStats } from "../stats/types.ts"
import { nightTitles, type NightTitlesInput } from "./night-titles.ts"

const numbersOf = (
  playerId: string,
  change: Partial<PlayerStats> = {}
): PlayerStats => ({
  ...{ playerId, matches: 4, wins: 0, draws: 0, losses: 0, points: 0 },
  ...{ goals: 0, penaltyGoals: 0, assists: 0, ownGoals: 0 },
  ...{ penaltiesTaken: 0, penaltiesScored: 0, penaltiesSaved: 0 },
  ...{ playedS: 2400, goalkeeperMatches: 0, goalkeeperWins: 0 },
  ...{ goalsConceded: 0, cleanSheets: 0 },
  ...change,
})

const inGoal = (
  playerId: string,
  goalkeeperMatches: number,
  goalsConceded: number,
  change: Partial<PlayerStats> = {}
) => numbersOf(playerId, { goalkeeperMatches, goalsConceded, ...change })

const elo = (playerId: string, before: number, after: number) => ({
  ...{ playerId, before, after },
})

/** `top_scorer: ana 3, bia 3`, one line for each title. */
function titlesOf(night: Partial<NightTitlesInput>): string[] {
  return nightTitles({
    ...{ stats: [], championPlayerIds: [], eloChanges: [], previousNights: [] },
    ...{ goalkeeperMode: "per_team", ...night },
  }).map(
    ({ type, winners }) =>
      `${type}: ${winners.map(({ playerId, value }) => `${playerId} ${String(value)}`).join(", ")}`
  )
}

describe("nightTitles", () => {
  it("RN-222: gives everyone of the champions the first place, in the order of the ids", () => {
    const stats = ["ana", "bia", "caio"].map((id) => numbersOf(id))

    expect(titlesOf({ stats, championPlayerIds: ["caio", "ana"] })).toEqual([
      "night_champion: ana 1, caio 1",
    ])
  })

  it("gives the titles in the order they are shown, and one player may have them all", () => {
    const ana = inGoal("ana", 1, 2, { goals: 3, assists: 1 })

    expect(
      titlesOf({
        stats: [ana],
        championPlayerIds: ["ana"],
        eloChanges: [elo("ana", 1200, 1216)],
        previousNights: [[ana]],
      })
    ).toEqual([
      "night_champion: ana 1",
      "top_scorer: ana 3",
      "top_assister: ana 1",
      "best_goalkeeper: ana 2",
      "unbeaten: ana 2",
      "rising_elo: ana 16",
    ])
  })

  it("has no title in a night without goals, assists, goalkeepers and ELO gained", () => {
    expect(
      titlesOf({
        stats: [numbersOf("ana"), numbersOf("bia")],
        eloChanges: [elo("ana", 1200, 1200), elo("bia", 1200, 1190)],
      })
    ).toEqual([])
  })

  it("refuses who is a champion or has an ELO without having played", () => {
    expect(() => titlesOf({ championPlayerIds: ["ana"] })).toThrow(
      "ana did not play in the night"
    )
    expect(() => titlesOf({ eloChanges: [elo("ana", 1, 2)] })).toThrow(
      "ana did not play in the night"
    )
  })

  it("refuses the same player twice", () => {
    const stats = [numbersOf("ana"), numbersOf("ana")]

    expect(() => titlesOf({ stats })).toThrow("duplicate id in stats: ana")
  })
})

describe.each([
  ["RN-223", "goals", "top_scorer"],
  ["RN-224", "assists", "top_assister"],
] as const)("nightTitles %s: who has more %s", (_rule, key, title) => {
  const player = (id: string, count: number, matches: number, wins: number) =>
    numbersOf(id, { [key]: count, matches, wins })

  it.each([
    [
      "the most, whatever the rest says",
      [player("ana", 2, 1, 1), player("bia", 3, 9, 0)],
      "bia 3",
    ],
    [
      "on a tie, the one with fewer matches",
      [player("ana", 2, 5, 5), player("bia", 2, 4, 0)],
      "bia 2",
    ],
    [
      "then the one with more wins",
      [player("ana", 2, 4, 1), player("bia", 2, 4, 2)],
      "bia 2",
    ],
    [
      "everyone who still ties",
      [
        ...[player("caio", 2, 4, 1), player("ana", 2, 4, 1)],
        player("bia", 2, 4, 0),
      ],
      "ana 2, caio 2",
    ],
  ])("%s", (_case, stats, winners) => {
    expect(titlesOf({ stats })).toEqual([`${title}: ${winners}`])
  })
})

describe("nightTitles RN-225: the best goalkeeper", () => {
  it.each([
    [
      "concedes less, whatever the rest says",
      [
        inGoal("kai", 4, 2, { penaltiesSaved: 3, goalkeeperWins: 4 }),
        inGoal("kim", 4, 1),
      ],
      "kim 1",
    ],
    [
      "on a tie, saved more penalties",
      [
        inGoal("kai", 4, 1, { goalkeeperWins: 4 }),
        inGoal("kim", 4, 1, { penaltiesSaved: 1 }),
      ],
      "kim 1",
    ],
    [
      "then won more of the matches in the goal, not of all of them",
      [
        inGoal("kai", 4, 1, { wins: 9, goalkeeperWins: 1 }),
        inGoal("kim", 4, 1, { wins: 2, goalkeeperWins: 2 }),
      ],
      "kim 1",
    ],
    [
      "shares it when they still tie, whatever the matches in the goal",
      [inGoal("kim", 2, 0), inGoal("kai", 4, 0)],
      "kai 0, kim 0",
    ],
    [
      "competes with exactly half of the matches of who had the most",
      [inGoal("kai", 6, 5), inGoal("kim", 3, 2)],
      "kim 2",
    ],
    [
      "does not compete with less than half",
      [inGoal("kai", 6, 5), inGoal("kim", 2, 0)],
      "kai 5",
    ],
    [
      "does not round half of an odd number down",
      [inGoal("kai", 5, 5), inGoal("kim", 2, 0), inGoal("keo", 3, 1)],
      "keo 1",
    ],
    [
      "is someone even in a night of a single match",
      [inGoal("kai", 1, 7), inGoal("kim", 1, 3)],
      "kim 3",
    ],
  ])("%s", (_case, stats, winners) => {
    expect(titlesOf({ stats: [...stats, numbersOf("ana")] })).toEqual([
      `best_goalkeeper: ${winners}`,
    ])
  })

  it.each([
    ["per_team", 1],
    ["fixed", 1],
    ["none", 0],
  ] as const)(
    "with the mode %s there are %i titles",
    (goalkeeperMode, many) => {
      expect(
        titlesOf({ goalkeeperMode, stats: [inGoal("kai", 3, 0)] })
      ).toHaveLength(many)
    }
  )
})

describe("nightTitles RN-227: the ELO on the rise", () => {
  const stats = [
    numbersOf("ana", { goals: 1, assists: 9 }),
    numbersOf("bia", { goals: 2, assists: 0 }),
    numbersOf("caio", { goals: 2, assists: 1 }),
    numbersOf("duda", { goals: 2, assists: 1 }),
  ]
  const risingOf = (eloChanges: NightTitlesInput["eloChanges"]) =>
    titlesOf({ stats, eloChanges }).filter((title) =>
      title.startsWith("rising_elo")
    )

  it.each([
    [
      "gained more, whatever the goals say",
      [elo("ana", 1000, 1020), elo("bia", 1400, 1419)],
      "ana 20",
    ],
    [
      "on a tie, scored more",
      [elo("ana", 1000, 1020), elo("bia", 1400, 1420)],
      "bia 20",
    ],
    [
      "then assisted more",
      [elo("bia", 1000, 1020), elo("caio", 1400, 1420)],
      "caio 20",
    ],
    [
      "shares it when they still tie",
      [elo("duda", 1000, 1001), elo("caio", 1400, 1401)],
      "caio 1, duda 1",
    ],
  ])("%s", (_case, eloChanges, winners) => {
    expect(risingOf(eloChanges)).toEqual([`rising_elo: ${winners}`])
  })
})

describe("nightTitles RN-226: the unbeaten", () => {
  const won = (playerId: string) => numbersOf(playerId, { wins: 4 })
  const drew = (playerId: string) => numbersOf(playerId, { draws: 4 })
  const lost = (playerId: string) => numbersOf(playerId, { wins: 3, losses: 1 })

  /** The nights of Ana, from the oldest to this one. */
  it.each([
    ["a first night has no title", [[won("ana")]], []],
    ["the second in a row has", [[won("ana")], [won("ana")]], ["ana 2"]],
    [
      "the third has it again",
      [[won("ana")], [won("ana")], [won("ana")]],
      ["ana 3"],
    ],
    ["a draw does not break it", [[drew("ana")], [drew("ana")]], ["ana 2"]],
    [
      "a night without playing neither counts nor breaks it",
      [[won("ana")], [lost("bia")], [], [won("ana")]],
      ["ana 2"],
    ],
    [
      "a single defeat in this night breaks it",
      [[won("ana")], [won("ana")], [lost("ana")]],
      [],
    ],
    [
      "a defeat in the middle starts again from one",
      [[won("ana")], [won("ana")], [lost("ana")], [won("ana")]],
      [],
    ],
    [
      "and counts only what came after it",
      [[won("ana")], [lost("ana")], [won("ana")], [drew("ana")]],
      ["ana 2"],
    ],
    [
      "who did not play in this night does not have it",
      [[won("ana")], [won("ana")], [won("bia")]],
      [],
    ],
    [
      "everyone who gets there has it, each with a number",
      [
        [won("bia")],
        [won("ana"), won("bia"), won("caio")],
        [won("caio"), won("bia"), won("ana"), won("duda")],
      ],
      ["ana 2, bia 3, caio 2"],
    ],
  ])("%s", (_case, nights, winners) => {
    const [stats = [], ...previousNights] = nights.toReversed()

    expect(titlesOf({ stats, previousNights })).toEqual(
      winners.map((list) => `unbeaten: ${list}`)
    )
  })

  it("refuses the same player twice in a night", () => {
    const previousNights = [[won("ana"), lost("ana")]]

    expect(() => titlesOf({ previousNights })).toThrow(
      "duplicate id in previousNights: ana"
    )
  })
})
