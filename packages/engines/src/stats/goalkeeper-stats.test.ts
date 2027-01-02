import { describe, expect, it } from "vitest"
import { goal, missedPenalty, ownGoal, stay } from "../match/testing/states.ts"
import type { MatchEvent, MatchStay } from "../match/types.ts"
import { playerStats } from "./player-stats.ts"
import { matchOf } from "./testing/matches.ts"
import type { PlayedMatch } from "./types.ts"

const inGoal = (
  playerId: string,
  teamId: string,
  change: Partial<MatchStay> = {}
) => stay(playerId, teamId, { ...change, role: "goalkeeper" })

const LINE = [stay("ana", "A"), stay("caio", "B")]

/** Kai leaves the goal of team A to Kim at 200. */
const CHANGE_AT_200 = [
  ...LINE,
  inGoal("kai", "A", { leftAtS: 200 }),
  inGoal("kim", "A", { enteredAtS: 200 }),
  inGoal("keo", "B"),
]

const goalOfB = (minuteS: number | null, change = {}) =>
  goal({ teamId: "B", playerId: "caio", minuteS, ...change })

const withEvents = (
  stays: readonly MatchStay[],
  ...events: readonly MatchEvent[]
) => matchOf("m1", "A 0-1 B", { stays, events })

/** `kai 1g 2m 0c`: goals conceded, matches in the goal and clean sheets. */
function goalkeepers(...matches: readonly PlayedMatch[]): string[] {
  return playerStats({ matches })
    .filter(({ goalkeeperMatches }) => goalkeeperMatches > 0)
    .map(
      ({ playerId, goalsConceded, goalkeeperMatches, cleanSheets }) =>
        `${playerId} ${String(goalsConceded)}g ${String(goalkeeperMatches)}m ${String(cleanSheets)}c`
    )
}

describe("playerStats: goals conceded", () => {
  it("RN-225: each goalkeeper concedes only while in the goal, and who enters has the second of the change", () => {
    expect(
      goalkeepers(withEvents(CHANGE_AT_200, goalOfB(199), goalOfB(201)))
    ).toEqual(["kai 1g 1m 0c", "keo 0g 1m 1c", "kim 1g 1m 0c"])
    expect(goalkeepers(withEvents(CHANGE_AT_200, goalOfB(200)))).toEqual([
      "kai 0g 1m 1c",
      "keo 0g 1m 1c",
      "kim 1g 1m 0c",
    ])
  })

  it("RN-225: an own goal is conceded by the goalkeeper of who scored it", () => {
    const match = withEvents(
      CHANGE_AT_200,
      ownGoal({ minuteS: 300 }),
      ownGoal({ playerId: "kim", minuteS: 400 })
    )

    expect(goalkeepers(match)).toEqual([
      "kai 0g 1m 1c",
      "keo 0g 1m 1c",
      "kim 2g 1m 0c",
    ])
  })

  it("RN-225: without a minute, the goal is of who started in the goal", () => {
    const ownGoalOfA = ownGoal({ minuteS: null })

    expect(
      goalkeepers(withEvents(CHANGE_AT_200, goalOfB(null), ownGoalOfA))
    ).toEqual(["kai 2g 1m 0c", "keo 0g 1m 1c", "kim 0g 1m 1c"])
  })

  it("RN-225: of two at second 0, who started is the one recorded first", () => {
    const stays = [
      ...LINE,
      inGoal("kim", "A", { leftAtS: 0 }),
      inGoal("kai", "A"),
    ]

    expect(goalkeepers(withEvents(stays, goalOfB(null)))).toEqual([
      "kai 0g 1m 1c",
      "kim 1g 1m 0c",
    ])
  })

  it("RN-225: nobody concedes while the goal is empty", () => {
    const stays = [
      ...LINE,
      inGoal("kai", "A", { enteredAtS: 100, leftAtS: 200 }),
    ]

    expect(
      goalkeepers(withEvents(stays, goalOfB(50), goalOfB(300), goalOfB(null)))
    ).toEqual(["kai 0g 1m 1c"])
  })

  it("RN-003: a voided goal is conceded by nobody", () => {
    const match = withEvents(
      CHANGE_AT_200,
      goalOfB(100, { isVoided: true }),
      goalOfB(null, { isVoided: true })
    )

    expect(goalkeepers(match)).toEqual([
      "kai 0g 1m 1c",
      "keo 0g 1m 1c",
      "kim 0g 1m 1c",
    ])
  })

  it("RN-225: who left the goal and came back concedes in both stays", () => {
    const stays = [
      ...LINE,
      inGoal("kai", "A", { leftAtS: 100 }),
      inGoal("kim", "A", { enteredAtS: 100, leftAtS: 200 }),
      inGoal("kai", "A", { enteredAtS: 200 }),
    ]

    expect(
      goalkeepers(withEvents(stays, goalOfB(50), goalOfB(150), goalOfB(250)))
    ).toEqual(["kai 2g 1m 0c", "kim 1g 1m 0c"])
  })

  it("RN-225: who defended both goals concedes the goals of each one", () => {
    const stays = [
      ...LINE,
      inGoal("kai", "A", { leftAtS: 200 }),
      inGoal("kai", "B", { enteredAtS: 200 }),
    ]

    expect(
      goalkeepers(
        withEvents(
          stays,
          goalOfB(100),
          goalOfB(300),
          goal({ minuteS: 100 }),
          goal({ minuteS: 300 })
        )
      )
    ).toEqual(["kai 2g 1m 0c"])
  })

  it("does not charge a goal to who scored it and then took that goal in the same second", () => {
    const stays = [
      ...LINE,
      stay("bia", "B", { leftAtS: 200 }),
      inGoal("bia", "A", { enteredAtS: 200 }),
      inGoal("kai", "A", { leftAtS: 200 }),
    ]

    expect(
      goalkeepers(withEvents(stays, goalOfB(200, { playerId: "bia" })))
    ).toEqual(["bia 0g 1m 1c", "kai 1g 1m 0c"])
  })

  it("charges a goal recorded beyond the end to who ended in the goal", () => {
    const stays = [...LINE, inGoal("kai", "A", { leftAtS: 600 })]

    expect(goalkeepers(withEvents(stays, goalOfB(603)))).toEqual([
      "kai 1g 1m 0c",
    ])
  })

  it.each([
    { change: 603, goalAt: 604, conceder: "kim" },
    { change: 605, goalAt: 606, conceder: "kim" },
    { change: 603, goalAt: 602, conceder: "kai" },
  ])(
    "charges a goal at $goalAt to $conceder, with a change at $change after the end",
    ({ change, goalAt, conceder }) => {
      const stays = [
        ...LINE,
        inGoal("kai", "A", { leftAtS: change }),
        inGoal("kim", "A", { enteredAtS: change, leftAtS: change }),
      ]
      const stats = playerStats({
        matches: [withEvents(stays, goalOfB(goalAt))],
      })

      expect(
        stats.flatMap(({ playerId, goalsConceded }) =>
          goalsConceded > 0 ? [[playerId, goalsConceded]] : []
        )
      ).toEqual([[conceder, 1]])
    }
  )

  it("charges nobody for a goal after the end when who was in the goal had gone to the line", () => {
    const stays = [
      ...LINE,
      inGoal("kai", "A", { leftAtS: 603 }),
      stay("kai", "A", { enteredAtS: 603, leftAtS: 603 }),
    ]

    expect(goalkeepers(withEvents(stays, goalOfB(604)))).toEqual([
      "kai 0g 1m 1c",
    ])
  })
})

describe("playerStats: matches in the goal", () => {
  it("RN-225: who went from the line to the goal has one match, and concedes only in the goal", () => {
    const match = matchOf("m1", "A 3-2 B", {
      stays: [
        stay("ana", "A", { leftAtS: 200 }),
        inGoal("ana", "A", { enteredAtS: 200 }),
        inGoal("kai", "A", { leftAtS: 200 }),
        stay("caio", "B"),
      ],
      events: [goalOfB(100), goalOfB(300)],
    })

    const [ana, , kai] = playerStats({ matches: [match] })
    expect(ana).toMatchObject({
      ...{ matches: 1, wins: 1, playedS: 600 },
      ...{ goalkeeperMatches: 1, goalkeeperWins: 1, goalsConceded: 1 },
    })
    expect(kai).toMatchObject({ playedS: 200, goalsConceded: 1 })
  })

  it("RN-116 RN-225: counts the wins only of the matches in the goal, by the side defended", () => {
    const matches = [
      matchOf("m1", "A 1-0 B", { stays: [inGoal("kai", "A")] }),
      matchOf("m2", "A 1-0 C", { stays: [inGoal("kai", "C")] }),
      matchOf("m3", "A 1-0 B", { stays: [stay("kai", "A")] }),
    ]

    expect(playerStats({ matches })[0]).toMatchObject({
      ...{ matches: 3, wins: 2, losses: 1 },
      ...{ goalkeeperMatches: 2, goalkeeperWins: 1, cleanSheets: 2 },
    })
  })

  it("RN-120: a penalty is saved by the goalkeeper that the event names", () => {
    const saved = { result: "saved", playerId: "caio", teamId: "B" } as const
    const match = withEvents(
      CHANGE_AT_200,
      missedPenalty({ ...saved, minuteS: 100, relatedPlayerId: "kai" }),
      missedPenalty({ ...saved, minuteS: 300, relatedPlayerId: null }),
      missedPenalty({ playerId: "caio", teamId: "B", minuteS: 400 })
    )

    expect(
      playerStats({ matches: [match] }).map(({ playerId, penaltiesSaved }) => [
        playerId,
        penaltiesSaved,
      ])
    ).toEqual([
      ["ana", 0],
      ["caio", 0],
      ["kai", 1],
      ["keo", 0],
      ["kim", 0],
    ])
  })
})
