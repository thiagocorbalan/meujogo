import { describe, expect, it } from "vitest"
import { seededRandom } from "../draw/seeded-random.ts"
import { rankTeams } from "./rank-teams.ts"
import { score } from "./testing/night.ts"
import type { MatchScore } from "./types.ts"

function positions(teamIds: string, matches: readonly MatchScore[]): string {
  return rankTeams({ teamIds: [...teamIds], matches })
    .map(({ teamId, position }) => `${String(position)}${teamId}`)
    .join(" ")
}

function champions(teamIds: string, matches: readonly MatchScore[]): string {
  return rankTeams({ teamIds: [...teamIds], matches })
    .filter(({ isChampion }) => isChampion)
    .map(({ teamId }) => teamId)
    .join("")
}

describe("rankTeams", () => {
  it("RN-101 CALC-03: a win is worth 3 and a loss 0, and a team without a match has zeros", () => {
    expect(
      rankTeams({ teamIds: ["A", "B", "C"], matches: [score("AB", "3-1")] })
    ).toEqual([
      {
        teamId: "A",
        position: 1,
        points: 3,
        matches: 1,
        wins: 1,
        draws: 0,
        losses: 0,
        goalsFor: 3,
        goalsAgainst: 1,
        goalDifference: 2,
        isChampion: true,
      },
      {
        teamId: "C",
        position: 2,
        points: 0,
        matches: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        isChampion: false,
      },
      {
        teamId: "B",
        position: 3,
        points: 0,
        matches: 1,
        wins: 0,
        draws: 0,
        losses: 1,
        goalsFor: 1,
        goalsAgainst: 3,
        goalDifference: -2,
        isChampion: false,
      },
    ])
  })

  it("RN-101 RN-113: a draw is worth 1 to both, also in the first match", () => {
    const standings = rankTeams({
      teamIds: ["A", "B"],
      matches: [score("AB", "1-1")],
    })

    expect(
      standings.map(({ points, wins, draws, losses }) => [
        points,
        wins,
        draws,
        losses,
      ])
    ).toEqual([
      [1, 0, 1, 0],
      [1, 0, 1, 0],
    ])
  })

  it("RN-102: more points come first, even with a worse goal difference", () => {
    expect(
      positions("ABCD", [
        score("AC", "9-0"),
        score("BD", "1-0"),
        score("BD", "0-0"),
      ])
    ).toBe("1B 2A 3D 4C")
  })

  it("RN-102: with equal points, goal difference beats goals scored", () => {
    expect(positions("ABCD", [score("AC", "3-2"), score("BD", "2-0")])).toBe(
      "1B 2A 3C 4D"
    )
  })

  it("RN-102: with equal goal difference, goals scored decide", () => {
    expect(positions("ABCD", [score("AC", "1-0"), score("BD", "3-2")])).toBe(
      "1B 2A 3D 4C"
    )
  })

  it("RN-102: with equal goals scored, the match between the two decides", () => {
    expect(
      positions("BADC", [
        score("AB", "1-0"),
        score("BC", "1-0"),
        score("DA", "1-0"),
      ])
    ).toBe("1D 2A 3B 4C")
  })

  it("CALC-04: head-to-head points beat head-to-head goal difference", () => {
    expect(
      positions("BACD", [
        score("AB", "1-0"),
        score("BA", "0-1"),
        score("AB", "0-5"),
        score("BC", "1-0"),
        score("CB", "7-0"),
        score("AD", "4-4"),
        score("BD", "0-0"),
      ])
    ).toBe("1A 2B 3C 4D")
  })

  it("CALC-04: 3 teams in a circle are decided by the goal difference among them", () => {
    expect(
      positions("BCAD", [
        score("AB", "3-0"),
        score("BC", "1-0"),
        score("CA", "1-0"),
        score("AD", "3-2"),
        score("BD", "5-0"),
        score("CD", "5-2"),
      ])
    ).toBe("1A 2C 3B 4D")
  })

  it("RN-102: 3 teams tied in everything are co-champions, and the next position is 4", () => {
    const circle = [
      score("AB", "1-0"),
      score("BC", "1-0"),
      score("CA", "1-0"),
      score("AD", "1-0"),
      score("BD", "1-0"),
      score("CD", "1-0"),
    ]

    expect(positions("DABC", circle)).toBe("1A 1B 1C 4D")
    expect(champions("DABC", circle)).toBe("ABC")
  })

  it("CALC-04: goals scored among the tied teams do not decide", () => {
    expect(
      positions("DCBA", [
        score("AB", "3-2"),
        score("BC", "1-0"),
        score("CA", "1-0"),
        score("AD", "1-0"),
        score("BD", "1-0"),
        score("CD", "3-2"),
      ])
    ).toBe("1C 1B 1A 4D")
  })

  it("RN-102: tied teams that never met stay tied", () => {
    const matches = [score("AC", "2-1"), score("BD", "2-1")]

    expect(positions("ABCD", matches)).toBe("1A 1B 3C 3D")
    expect(champions("ABCD", matches)).toBe("AB")
  })

  it("CALC-04: of 4 tied teams, 2 still equal after the head-to-head stay tied, although one beat the other", () => {
    expect(
      positions("DCBAEF", [
        score("CD", "1-0"),
        score("DB", "1-0"),
        score("AC", "1-0"),
        score("EA", "1-0"),
        score("BE", "1-0"),
        score("EF", "5-0"),
      ])
    ).toBe("1E 2A 3D 3C 5B 6F")
  })

  it("RN-102: a session without goals ends with every team that played tied", () => {
    const matches = [score("AB", "0-0"), score("AC", "0-0"), score("BC", "0-0")]

    expect(positions("ABCD", matches)).toBe("1A 1B 1C 4D")
    expect(champions("ABCD", matches)).toBe("ABC")
  })

  it("RN-102: without a finished match nobody is champion", () => {
    expect(positions("ABC", [])).toBe("1A 1B 1C")
    expect(champions("ABC", [])).toBe("")
  })

  it("RN-102: the order of the data and the sides of the field change nothing", () => {
    const random = seededRandom(86)
    const teamIds = ["A", "B", "C", "D", "E"]
    for (let night = 0; night < 300; night++) {
      // Few goals, so that ties happen at every level.
      const matches = Array.from({ length: random.below(9) }, () =>
        score(
          random.shuffle(teamIds).slice(0, 2).join(""),
          `${String(random.below(3))}-${String(random.below(3))}`
        )
      )
      const standings = rankTeams({ teamIds, matches })
      const shuffled = random.shuffle(matches)

      expect(rankTeams({ teamIds, matches: shuffled })).toEqual(standings)
      expect(
        rankTeams({ teamIds, matches: shuffled.map(switchSides) })
      ).toEqual(standings)
      expect(
        rankTeams({ teamIds: random.shuffle(teamIds), matches }).toSorted(
          byTeamId
        )
      ).toEqual(standings.toSorted(byTeamId))
      expect(
        standings.reduce((sum, { goalDifference }) => sum + goalDifference, 0)
      ).toBe(0)
    }
  })

  it.each([
    ["a repeated team", ["A", "A"], []],
    ["a team that is not in teamIds", ["A", "B"], [score("AC", "1-0")]],
    ["a team against itself", ["A", "B"], [score("AA", "1-0")]],
    ["negative goals", ["A", "B"], [{ ...score("AB", "0-0"), goalsA: -1 }]],
    ["half a goal", ["A", "B"], [{ ...score("AB", "0-0"), goalsB: 0.5 }]],
  ])("rejects %s", (_, teamIds, matches) => {
    expect(() => rankTeams({ teamIds, matches })).toThrow(RangeError)
  })
})

function switchSides({
  teamAId,
  teamBId,
  goalsA,
  goalsB,
}: MatchScore): MatchScore {
  return {
    teamAId: teamBId,
    teamBId: teamAId,
    goalsA: goalsB,
    goalsB: goalsA,
  }
}

function byTeamId(
  one: { readonly teamId: string },
  other: { readonly teamId: string }
): number {
  return one.teamId < other.teamId ? -1 : 1
}
