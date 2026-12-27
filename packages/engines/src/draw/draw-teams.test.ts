import { describe, expect, it } from "vitest"
import { drawTeams } from "./draw-teams.ts"
import { summarizeTeam } from "./summarize-team.ts"
import { MANY_DRAWS } from "./testing/many-draws.ts"
import { idsOf, player, roster } from "./testing/players.ts"
import type { DrawInput, DrawPlayer } from "./types.ts"

function drawnIds(input: DrawInput<DrawPlayer>) {
  const { teams, queue } = drawTeams(input)
  return {
    teams: teams.map((team) => idsOf(team.players)),
    queue: idsOf(queue),
  }
}

const sizes = [
  { teamCount: 2, playersPerTeam: 1, confirmed: 2 },
  { teamCount: 2, playersPerTeam: 5, confirmed: 10 },
  { teamCount: 2, playersPerTeam: 5, confirmed: 14 },
  { teamCount: 3, playersPerTeam: 5, confirmed: 20 },
  { teamCount: 5, playersPerTeam: 2, confirmed: 12 },
  { teamCount: 2, playersPerTeam: 7, confirmed: 31 },
]

describe.each(["random", "balanced"] as const)(
  "drawTeams in %s mode",
  MANY_DRAWS,
  (mode) => {
    // A balanced draw searches, so each one costs much more.
    const seeds = mode === "random" ? 40 : 2

    it.each(sizes)(
      "RN-042: $confirmed players fill $teamCount teams of $playersPerTeam and the rest queues",
      ({ teamCount, playersPerTeam, confirmed }) => {
        const players = roster(confirmed)
        for (let seed = 0; seed < seeds; seed++) {
          const { teams, queue } = drawnIds({
            mode,
            players,
            teamCount,
            playersPerTeam,
            seed,
          })

          expect(teams).toHaveLength(teamCount)
          for (const team of teams) expect(team).toHaveLength(playersPerTeam)
          expect(queue).toHaveLength(confirmed - teamCount * playersPerTeam)
          expect([...teams.flat(), ...queue].sort()).toEqual(
            idsOf(players).sort()
          )
        }
      }
    )

    it("RN-042: everyone has the same chance of queueing", () => {
      const players = [player("ace", { elo: 1900 }), player("a"), player("b")]
      const draws = mode === "random" ? 600 : 36
      const queued = new Map(players.map(({ id }) => [id, 0]))
      for (let seed = 0; seed < draws; seed++) {
        const { queue } = drawnIds({
          mode,
          players,
          teamCount: 2,
          playersPerTeam: 1,
          seed,
        })
        for (const id of queue) queued.set(id, (queued.get(id) ?? 0) + 1)
      }

      // One of 3 queues: 36 draws give 12 each, with a deviation close to 3.
      for (const times of queued.values()) {
        expect(times).toBeGreaterThan(draws / 9)
        expect(times).toBeLessThan(draws / 1.5)
      }
    })

    it("RN-219: the same seed repeats the draw", () => {
      const input = {
        mode,
        players: roster(20),
        teamCount: 3,
        playersPerTeam: 5,
        seed: 2027,
      }

      expect(drawTeams(input)).toEqual(drawTeams(input))
    })

    it("RN-219: seeds that differ only above 32 bits or in sign draw differently", () => {
      const input = {
        mode,
        players: roster(8),
        teamCount: 2,
        playersPerTeam: 3,
      }
      const draws = [1, -1, 1 + 2 ** 32, Number.MAX_SAFE_INTEGER].map((seed) =>
        JSON.stringify(drawnIds({ ...input, seed }))
      )

      expect(new Set(draws).size).toBe(4)
    })

    it("RN-042: returns the objects received and leaves the input alone", () => {
      const players = roster(12).map((item) =>
        Object.freeze({ ...item, nickname: item.id.toUpperCase() })
      )
      Object.freeze(players)
      const { teams, queue } = drawTeams({
        mode,
        players,
        teamCount: 2,
        playersPerTeam: 5,
        seed: 7,
      })

      const returned = [...teams.flatMap((team) => team.players), ...queue]
      expect(new Set(returned)).toEqual(new Set(players))
      expect(returned.every((item) => players.includes(item))).toBe(true)
      expect(returned[0].nickname).toBe(returned[0].id.toUpperCase())
    })

    it("RN-220: each team comes with its summary", () => {
      const { teams } = drawTeams({
        mode,
        players: roster(20),
        teamCount: 3,
        playersPerTeam: 5,
        seed: 3,
      })

      for (const { players, summary } of teams) {
        expect(summary).toEqual(summarizeTeam(players))
      }
    })

    const valid: DrawInput<DrawPlayer> = {
      mode,
      players: roster(10),
      teamCount: 2,
      playersPerTeam: 5,
      seed: 1,
    }
    const weights = { elo: 1, skill: 1, pace: 1, goals: 1, position: 1 }

    it.each<[string, Partial<DrawInput<DrawPlayer>>]>([
      ["an unknown mode", { mode: "snake" as "random" }],
      ["1 team", { teamCount: 1 }],
      ["a fractional number of teams", { teamCount: 2.5 }],
      ["NaN teams", { teamCount: Number.NaN }],
      ["infinite teams", { teamCount: Number.POSITIVE_INFINITY }],
      ["more teams than players", { teamCount: Number.MAX_SAFE_INTEGER }],
      ["0 players a side", { playersPerTeam: 0 }],
      ["negative players a side", { playersPerTeam: -5 }],
      ["fractional players a side", { playersPerTeam: 4.5 }],
      ["one player short", { players: roster(9) }],
      ["no players", { players: [] }],
      ["a repeated id", { players: [...roster(10), player("p0")] }],
      ["a NaN elo", { players: [...roster(10), player("x", { elo: NaN })] }],
      [
        "negative goals",
        { players: [...roster(10), player("x", { goalsPerMatch: -1 })] },
      ],
      ["a negative weight", { weights: { ...weights, pace: -1 } }],
      ["an infinite weight", { weights: { ...weights, goals: Infinity } }],
      ["a fractional seed", { seed: 1.5 }],
      ["a NaN seed", { seed: Number.NaN }],
      ["an unsafe seed", { seed: 2 ** 53 }],
    ])("RN-041 RN-042: rejects %s", (_, invalid) => {
      expect(() => drawTeams({ ...valid, ...invalid })).toThrow(RangeError)
    })

    it("RN-042: an invalid id says that it came from players", () => {
      for (const id of ["p0", 7 as unknown as string]) {
        const players = [...roster(10), player(id)]

        expect(() => drawTeams({ ...valid, players })).toThrow("in players")
      }
    })
  }
)

describe("drawTeams in random mode only", () => {
  it("RN-217: other ELO, attributes, goals and weights do not change the draw", () => {
    for (let seed = 0; seed < 50; seed++) {
      const input = {
        mode: "random" as const,
        teamCount: 3,
        playersPerTeam: 5,
        seed,
      }
      const draw = drawnIds({ ...input, players: roster(18) })

      expect(drawnIds({ ...input, players: roster(18, 5) })).toEqual(draw)
      expect(
        drawnIds({
          ...input,
          players: roster(18, 9),
          weights: { elo: 9, skill: 0, pace: 3, goals: 0, position: 1 },
        })
      ).toEqual(draw)
    }
  })

  it("RN-043: every division of 4 players is equally likely", () => {
    const times = new Map<string, number>()
    for (let seed = 0; seed < 3000; seed++) {
      const { teams } = drawnIds({
        mode: "random",
        players: roster(4),
        teamCount: 2,
        playersPerTeam: 2,
        seed,
      })
      const key = teams.map((team) => team.sort().join("")).join("|")
      times.set(key, (times.get(key) ?? 0) + 1)
    }

    // 6 ordered divisions, 500 each, with a deviation close to 20.
    expect(times.size).toBe(6)
    for (const count of times.values()) {
      expect(count).toBeGreaterThan(400)
      expect(count).toBeLessThan(600)
    }
  })
})

describe("drawTeams with a stored seed", () => {
  it.each([
    {
      mode: "random" as const,
      teams: [
        ["p0", "p6", "p2"],
        ["p7", "p5", "p1"],
      ],
      queue: ["p3", "p4"],
      teamCount: 2,
    },
    {
      mode: "balanced" as const,
      teams: [
        ["p6", "p4", "p11"],
        ["p10", "p2", "p3"],
        ["p0", "p5", "p1"],
      ],
      queue: ["p7", "p9", "p8"],
      teamCount: 3,
    },
  ])(
    "RN-219: seed 42 keeps giving the same $mode draw",
    ({ mode, teams, queue, teamCount }) => {
      expect(
        drawnIds({
          mode,
          players: roster(teamCount * 3 + queue.length),
          teamCount,
          playersPerTeam: 3,
          seed: 42,
        })
      ).toEqual({ teams, queue })
    }
  )
})
