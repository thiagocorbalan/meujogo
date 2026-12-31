import { describe, expect, it } from "vitest"
import { seededRandom } from "../draw/seeded-random.ts"
import { suggestNextMatch } from "./suggest-next-match.ts"
import type { SuggestNextMatchInput } from "./suggest-next-match.ts"
import {
  match,
  NEW_TEAM_ORDER,
  teams,
  type MatchResult,
} from "./testing/night.ts"
import type { FinishedMatch, RotationMode } from "./types.ts"

function suggest(
  mode: RotationMode,
  sessionTeams: SuggestNextMatchInput["teams"],
  matches: readonly FinishedMatch[]
): string {
  const { teamAId, teamBId, waitingTeamIds, reason } = suggestNextMatch({
    mode,
    teams: sessionTeams,
    matches,
  })
  return `${teamAId}x${teamBId}, waiting ${waitingTeamIds.join("") || "none"}, ${reason}`
}

type Night = [played: string, result: MatchResult, suggested: string][]

/** Each match counts on top of all the ones before it. */
function expectNight(
  mode: RotationMode,
  sessionTeams: SuggestNextMatchInput["teams"],
  night: Night
): void {
  const matches: FinishedMatch[] = []
  for (const [played, result, suggested] of night) {
    matches.push(match(played, result))
    expect(
      suggest(mode, sessionTeams, matches),
      `after match ${String(matches.length)}`
    ).toBe(suggested)
  }
}

describe("suggestNextMatch with 2 teams", () => {
  it.each(["two_in_a_row", "winner_stays"] as const)(
    "RN-090: in %s the same teams always play, on the same sides",
    (mode) => {
      expectNight(mode, teams("RB"), [
        ["RB", "R wins", "RxB, waiting none, same_teams"],
        ["RB", "R wins", "RxB, waiting none, same_teams"],
        ["RB", "R wins", "RxB, waiting none, same_teams"],
        ["BR", "draw", "BxR, waiting none, same_teams"],
      ])
    }
  )

  it("RN-090: a draw in the first match asks for no choice", () => {
    expectNight("two_in_a_row", teams("RB"), [
      ["RB", "draw", "RxB, waiting none, same_teams"],
    ])
  })
})

describe("suggestNextMatch in two_in_a_row", () => {
  it("RN-091 RN-092 RN-093: 3 teams, where the first winner already counts 1", () => {
    expectNight("two_in_a_row", teams("RBG"), [
      ["RB", "R wins", "RxG, waiting B, loser_leaves"],
      ["RG", "G wins", "GxB, waiting R, two_in_a_row"],
      ["GB", "draw", "BxR, waiting G, two_in_a_row"],
      ["BR", "B wins", "RxG, waiting B, two_in_a_row"],
      ["RG", "draw", "GxB, waiting R, two_in_a_row"],
    ])
  })

  it("RN-091 RN-092: 3 teams, where the team chosen after a draw counts 1", () => {
    expectNight("two_in_a_row", teams("RBG"), [
      ["RB", "draw, B stays", "BxG, waiting R, chosen_stays"],
      ["BG", "B wins", "GxR, waiting B, two_in_a_row"],
      ["GR", "draw", "RxB, waiting G, two_in_a_row"],
    ])
  })

  it("RN-092 RN-093: 4 teams", () => {
    expectNight("two_in_a_row", teams("RBGY"), [
      ["RB", "B wins", "BxG, waiting YR, loser_leaves"],
      ["BG", "B wins", "GxY, waiting RB, two_in_a_row"],
      ["GY", "draw", "YxR, waiting BG, two_in_a_row"],
      ["YR", "R wins", "RxB, waiting GY, two_in_a_row"],
      ["RB", "R wins", "BxG, waiting YR, two_in_a_row"],
    ])
  })

  it("who wins the first match stays, whoever was chosen to", () => {
    const first = { ...match("RB", "R wins"), stayingTeamId: "B" }
    expect(
      suggestNextMatch({
        mode: "two_in_a_row",
        teams: teams("RBG"),
        matches: [first],
      })
    ).toMatchObject({ teamAId: "R", teamBId: "G", reason: "loser_leaves" })
  })

  it("RN-092 RN-093: 6 teams", () => {
    expectNight("two_in_a_row", teams("RBGYWK"), [
      ["RB", "draw, R stays", "RxG, waiting YWKB, chosen_stays"],
      ["RG", "G wins", "GxY, waiting WKBR, two_in_a_row"],
      ["GY", "draw", "YxW, waiting KBRG, two_in_a_row"],
      ["YW", "Y wins", "WxK, waiting BRGY, two_in_a_row"],
      ["WK", "K wins", "KxB, waiting RGYW, two_in_a_row"],
      ["KB", "B wins", "BxR, waiting GYWK, two_in_a_row"],
    ])
  })

  it("RN-092 RN-094: teams swapped by hand leave none or both with 2 in a row", () => {
    expectNight("two_in_a_row", teams("RBGY"), [
      ["RB", "R wins", "RxG, waiting YB, loser_leaves"],
      ["GY", "G wins", "GxB, waiting RY, longest_on_field"],
      ["GB", "draw", "BxR, waiting YG, two_in_a_row"],
      ["BG", "G wins", "BxR, waiting YG, longest_on_field"],
    ])
  })
})

describe("suggestNextMatch in winner_stays", () => {
  it("RN-091 RN-092 RN-093: 3 teams, where the loser stays once the winner completes 2", () => {
    expectNight("winner_stays", teams("RBG"), [
      ["RB", "R wins", "RxG, waiting B, loser_leaves"],
      ["RG", "R wins", "BxG, waiting R, two_in_a_row"],
      ["BG", "B wins", "BxR, waiting G, winner_stays"],
      ["BR", "draw", "RxG, waiting B, two_in_a_row"],
      ["RG", "G wins", "GxB, waiting R, winner_stays"],
      ["GB", "G wins", "RxB, waiting G, two_in_a_row"],
    ])
  })

  it("RN-092: a defeat followed by a victory also completes 2 in a row", () => {
    expectNight("winner_stays", teams("RBG"), [
      ["RB", "R wins", "RxG, waiting B, loser_leaves"],
      ["RG", "R wins", "BxG, waiting R, two_in_a_row"],
      ["BG", "G wins", "RxB, waiting G, two_in_a_row"],
    ])
  })

  it("RN-092 RN-093: 4 teams, where both leave once the winner completes 2", () => {
    expectNight("winner_stays", teams("RBGY"), [
      ["RB", "B wins", "BxG, waiting YR, loser_leaves"],
      ["BG", "B wins", "YxR, waiting GB, both_leave"],
      ["YR", "draw", "YxG, waiting BR, longest_on_field"],
      ["YG", "Y wins", "BxR, waiting GY, both_leave"],
      ["BR", "R wins", "RxG, waiting YB, winner_stays"],
      ["RG", "draw", "GxY, waiting BR, two_in_a_row"],
    ])
  })

  it("RN-092 RN-093: 6 teams", () => {
    expectNight("winner_stays", teams("RBGYWK"), [
      ["RB", "draw, B stays", "BxG, waiting YWKR, chosen_stays"],
      ["BG", "B wins", "YxW, waiting KRGB, both_leave"],
      ["YW", "W wins", "WxK, waiting RGBY, winner_stays"],
      ["WK", "draw", "KxR, waiting GBYW, two_in_a_row"],
      ["KR", "R wins", "RxG, waiting BYWK, winner_stays"],
      ["RG", "G wins", "GxB, waiting YWKR, winner_stays"],
    ])
  })

  it("RN-093 RN-094: both teams swapped out by hand wait in the order they would leave", () => {
    expectNight("winner_stays", teams("RBGY"), [
      ["RB", "R wins", "RxG, waiting YB, loser_leaves"],
      ["RG", "draw", "GxY, waiting BR, two_in_a_row"],
      ["YB", "Y wins", "YxR, waiting GB, winner_stays"],
    ])
  })
})

describe("suggestNextMatch with a new team", () => {
  const [firstMatch, secondMatch] = [
    match("RB", "R wins"),
    match("RG", "R wins"),
  ]

  it("RN-047 RN-093: the new team waits behind the teams that already waited", () => {
    const sessionTeams = teams("RBG", { Y: 1 })

    expectNight("two_in_a_row", sessionTeams, [
      ["RB", "R wins", "RxG, waiting BY, loser_leaves"],
      ["RG", "G wins", "GxB, waiting YR, two_in_a_row"],
      ["GB", "G wins", "BxY, waiting RG, two_in_a_row"],
    ])
  })

  it("RN-047: a third team ends the fixed pair", () => {
    const matches = [match("RB", "R wins"), match("RB", "draw")]
    const sessionTeams = teams("RB", { G: 2 })

    expect(suggest("two_in_a_row", sessionTeams, matches)).toBe(
      "RxG, waiting B, longest_on_field"
    )
    matches.push(match("RG", "R wins"))
    expect(suggest("two_in_a_row", sessionTeams, matches)).toBe(
      "GxB, waiting R, two_in_a_row"
    )
  })

  it("RN-047 RN-092: a third team faces the loser when the winner completed 2", () => {
    const matches = [firstMatch, match("RB", "R wins")]

    expect(suggest("winner_stays", teams("RB", { G: 2 }), matches)).toBe(
      "BxG, waiting R, two_in_a_row"
    )
  })

  it("RN-047 RN-091: a third team after a first draw without a choice takes the place of Team B", () => {
    expect(
      suggest("winner_stays", teams("RB", { G: 1 }), [match("RB", "draw")])
    ).toBe("RxG, waiting B, longest_on_field")
  })

  it("RN-047 RN-092: a fourth team formed after the winner completed 2 makes both leave", () => {
    const matches = [firstMatch, secondMatch]

    expect(suggest("winner_stays", teams("RBG"), matches)).toBe(
      "BxG, waiting R, two_in_a_row"
    )
    expect(suggest("winner_stays", teams("RBG", { Y: 2 }), matches)).toBe(
      "BxY, waiting GR, both_leave"
    )
  })

  it("RN-047 RN-092: two teams formed after the winner completed 2 play each other", () => {
    const matches = [firstMatch, match("RB", "R wins")]

    expect(suggest("winner_stays", teams("RB", { G: 2, Y: 2 }), matches)).toBe(
      "GxY, waiting BR, both_leave"
    )
  })

  it("RN-047 RN-092: a team formed during the match waits ahead of who leaves it", () => {
    expect(
      suggest("winner_stays", teams("RBG", { Y: 1 }), [firstMatch, secondMatch])
    ).toBe("BxY, waiting GR, both_leave")
  })
})

describe("suggestNextMatch over many nights", () => {
  const RESULTS = ["A", "B", "draw"] as const

  function longestStreak(mode: RotationMode, count: number, seed: number) {
    const random = seededRandom(seed)
    const names = NEW_TEAM_ORDER.slice(0, count)
    const sessionTeams = teams(names)
    const matches: FinishedMatch[] = []
    const streaks = new Map<string, number>()
    let longest = 0
    let [teamAId, teamBId] = names
    for (let played = 0; played < 20; played++) {
      const result = RESULTS[random.below(RESULTS.length)]
      const winner = { A: teamAId, B: teamBId, draw: null }[result]
      matches.push({
        teamAId,
        teamBId,
        winnerId: winner,
        stayingTeamId:
          played === 0 && winner === null
            ? [teamAId, teamBId][random.below(2)]
            : undefined,
      })
      for (const { id } of sessionTeams) {
        const isPlaying = id === teamAId || id === teamBId
        const streak = isPlaying ? (streaks.get(id) ?? 0) + 1 : 0
        streaks.set(id, streak)
        longest = Math.max(longest, streak)
      }
      const next = suggestNextMatch({ mode, teams: sessionTeams, matches })
      expect(
        [next.teamAId, next.teamBId, ...next.waitingTeamIds].sort()
      ).toEqual([...names].sort())
      teamAId = next.teamAId
      teamBId = next.teamBId
    }
    return longest
  }

  it.each(["two_in_a_row", "winner_stays"] as const)(
    "RN-092: in %s nobody plays 3 in a row without a swap by hand",
    (mode) => {
      for (const count of [3, 4, 5, 6]) {
        for (let seed = 0; seed < 100; seed++) {
          expect(longestStreak(mode, count, seed)).toBe(2)
        }
      }
    }
  )
})

describe("suggestNextMatch input", () => {
  const valid: SuggestNextMatchInput = {
    mode: "two_in_a_row",
    teams: teams("RBG"),
    matches: [match("RB", "R wins")],
  }

  it("RN-091: a first draw among 3 teams needs the choice of who stays", () => {
    const suggestAfterDraw = () =>
      suggestNextMatch({ ...valid, matches: [match("RB", "draw")] })

    expect(suggestAfterDraw).toThrow(RangeError)
    expect(suggestAfterDraw).toThrow("stayingTeamId")
  })

  it("rejects a null choice and says which field it came from", () => {
    const stayingTeamId = null as unknown as string
    const matches = [{ ...match("RB", "draw"), stayingTeamId }]
    const suggestWithNull = () => suggestNextMatch({ ...valid, matches })

    expect(suggestWithNull).toThrow(RangeError)
    expect(suggestWithNull).toThrow(
      "stayingTeamId is not a team of the match: null"
    )
  })

  it("leaves the input alone and repeats the answer", () => {
    const input = {
      ...valid,
      teams: Object.freeze(teams("RBG")),
      matches: Object.freeze([Object.freeze(match("RB", "R wins"))]),
    }

    expect(suggestNextMatch(input)).toEqual(suggestNextMatch(input))
  })

  it.each<[string, Partial<SuggestNextMatchInput>]>([
    ["an unknown mode", { mode: "snake" as RotationMode }],
    ["a single team", { teams: teams("R"), matches: [] }],
    ["a repeated team", { teams: teams("RBR") }],
    ["3 teams before the first match", { matches: [] }],
    ["a team against itself", { matches: [match("RR", "draw")] }],
    ["an unknown team", { matches: [match("RY", "draw")] }],
    ["a winner that did not play", { matches: [match("RB", "G wins")] }],
    [
      "a chosen team that did not play",
      { matches: [match("RB", "draw, G stays")] },
    ],
    ["a team from after the last match", { teams: teams("RB", { G: 2 }) }],
    ["a fractional creation", { teams: teams("RB", { G: 0.5 }) }],
  ])("rejects %s", (_, invalid) => {
    expect(() => suggestNextMatch({ ...valid, ...invalid })).toThrow(RangeError)
  })
})
