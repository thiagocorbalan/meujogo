import { describe, expect, it } from "vitest"
import { seededRandom } from "../draw/seeded-random.ts"
import type { SeededRandom } from "../draw/seeded-random.ts"
import { changeGoalkeeper } from "./change-goalkeeper.ts"
import type { ChangeGoalkeeperInput } from "./change-goalkeeper.ts"
import { EVERYONE, MATCH, THREE_TEAMS } from "./testing/night.ts"
import type {
  GoalkeeperAssignment,
  GoalkeeperSlot,
  SessionPlayer,
} from "./types.ts"

const SIDE_A = { side: "a" } as const
const SIDE_B = { side: "b" } as const
const RED = { teamId: "red" }
const GREEN = { teamId: "green" }

const KEEPER_1_ON_A: GoalkeeperAssignment = {
  slot: SIDE_A,
  playerId: "keeper1",
  isImprovised: false,
}
const KEEPER_2_ON_B: GoalkeeperAssignment = {
  slot: SIDE_B,
  playerId: "keeper2",
  isImprovised: false,
}

function change(
  overrides: Partial<ChangeGoalkeeperInput> &
    Pick<ChangeGoalkeeperInput, "inPlayerId">
) {
  return changeGoalkeeper({
    mode: "fixed",
    teamIds: THREE_TEAMS,
    match: MATCH,
    players: EVERYONE,
    assignments: [KEEPER_1_ON_A, KEEPER_2_ON_B],
    slot: SIDE_A,
    outPlayerId: "keeper1",
    ...overrides,
  })
}

describe("changeGoalkeeper", () => {
  it("RN-052: an available goalkeeper takes the slot and keeps the other as is", () => {
    expect(change({ inPlayerId: "keeper3" })).toEqual({
      accepted: true,
      assignments: [
        { slot: SIDE_A, playerId: "keeper3", isImprovised: false },
        KEEPER_2_ON_B,
      ],
    })
  })

  it("RN-052: someone of a waiting team takes the slot for one match", () => {
    expect(change({ inPlayerId: "green1" })).toMatchObject({
      accepted: true,
      assignments: [
        { slot: SIDE_A, playerId: "green1", isImprovised: true },
        KEEPER_2_ON_B,
      ],
    })
  })

  it("RN-052: a field player takes the slot and someone waiting takes the line", () => {
    expect(
      change({ inPlayerId: "red1", replacementId: "queue1" })
    ).toMatchObject({
      accepted: true,
      assignments: [
        {
          slot: SIDE_A,
          playerId: "red1",
          replacementId: "queue1",
          isImprovised: true,
        },
        KEEPER_2_ON_B,
      ],
    })
  })

  it("RN-052: a field player takes the slot even with nobody for the line", () => {
    expect(change({ inPlayerId: "red1" })).toMatchObject({
      accepted: true,
      assignments: [
        { slot: SIDE_A, playerId: "red1", isImprovised: true },
        KEEPER_2_ON_B,
      ],
    })
  })

  describe("when a teammate takes the goal of an improvised goalkeeper", () => {
    const red1InGoal = {
      ...{ slot: SIDE_A, playerId: "red1", isImprovised: true },
    }
    const backToTheLine = {
      assignments: [red1InGoal, KEEPER_2_ON_B],
      outPlayerId: "red1",
      inPlayerId: "red2",
      replacementId: "red1",
      freedForTheLine: { playerId: "red1", isTeamShort: false },
    }

    it("lets who leaves the goal take the line", () => {
      expect(change(backToTheLine)).toEqual({
        accepted: true,
        assignments: [
          { ...red1InGoal, playerId: "red2", replacementId: "red1" },
          KEEPER_2_ON_B,
        ],
      })
    })

    it.each([
      ["when nobody is freed for it", { freedForTheLine: undefined }],
      [
        "when it is full and the goal goes to a guest",
        { inPlayerId: "green1" },
      ],
      ["for another player of the line", { replacementId: "blue1" }],
    ])("does not have that line %s", (_case, input) => {
      expect(change({ ...backToTheLine, ...input })).toEqual({
        accepted: false,
        refusal: "replacement_unavailable",
      })
    })

    it.each(["keeper1", "green1"])(
      "gives the place that the line has when %s takes the goal",
      (inPlayerId) => {
        const freedForTheLine = { playerId: "red1", isTeamShort: true }
        const input = { ...backToTheLine, inPlayerId, freedForTheLine }
        expect(change(input).accepted).toBe(true)
        expect(change({ ...input, replacementId: "queue1" })).toEqual({
          accepted: false,
          refusal: "replacement_unavailable",
        })
      }
    )

    it("never sends an available goalkeeper to the line", () => {
      expect(change({ inPlayerId: "red1", replacementId: "keeper1" })).toEqual({
        accepted: false,
        refusal: "replacement_unavailable",
      })
    })
  })

  it("RN-052: a goalkeeper takes an empty slot with nobody leaving", () => {
    expect(
      change({
        assignments: [KEEPER_2_ON_B],
        outPlayerId: undefined,
        inPlayerId: "keeper1",
      })
    ).toEqual({ accepted: true, assignments: [KEEPER_2_ON_B, KEEPER_1_ON_A] })
  })

  it("RN-050 RN-052: in per_team a waiting team can change its goalkeeper", () => {
    expect(
      change({
        mode: "per_team",
        assignments: [
          { slot: GREEN, playerId: "keeper1", isImprovised: false },
        ],
        slot: GREEN,
        inPlayerId: "keeper3",
      })
    ).toEqual({
      accepted: true,
      assignments: [{ slot: GREEN, playerId: "keeper3", isImprovised: false }],
    })
  })

  it.each([
    {
      why: "a second goalkeeper on the side",
      input: { outPlayerId: undefined, inPlayerId: "keeper3" },
      refusal: "slot_taken",
    },
    {
      why: "a second goalkeeper on the team",
      input: {
        mode: "per_team",
        assignments: [{ slot: RED, playerId: "keeper1", isImprovised: false }],
        slot: RED,
        outPlayerId: undefined,
        inPlayerId: "keeper3",
      },
      refusal: "slot_taken",
    },
    {
      why: "to take out who is not the goalkeeper of the slot",
      input: { outPlayerId: "keeper2", inPlayerId: "keeper3" },
      refusal: "slot_taken",
    },
    {
      why: "to take someone out of an empty slot",
      input: { assignments: [], inPlayerId: "keeper3" },
      refusal: "player_unavailable",
    },
    {
      why: "the goalkeeper of the other side",
      input: { inPlayerId: "keeper2" },
      refusal: "player_repeated",
    },
    {
      why: "the goalkeeper who already has the slot",
      input: { inPlayerId: "keeper1" },
      refusal: "player_repeated",
    },
    {
      why: "the goalkeeper of a waiting team in the goal of another",
      input: {
        mode: "per_team",
        assignments: [
          { slot: RED, playerId: "keeper1", isImprovised: false },
          { slot: GREEN, playerId: "keeper3", isImprovised: false },
        ],
        slot: RED,
        inPlayerId: "keeper3",
      },
      refusal: "player_repeated",
    },
    {
      why: "a field player of the other team",
      input: { inPlayerId: "blue1", replacementId: "queue1" },
      refusal: "player_unavailable",
    },
    {
      why: "an unavailable player",
      input: { inPlayerId: "injured" },
      refusal: "player_unavailable",
    },
    {
      why: "a replacement who cannot take the line",
      input: { inPlayerId: "red1", replacementId: "keeper3" },
      refusal: "replacement_unavailable",
    },
    {
      why: "a slot of another mode",
      input: { slot: RED, inPlayerId: "keeper3" },
      refusal: "unknown_slot",
    },
    {
      why: "any goalkeeper in none",
      input: { mode: "none", assignments: [], inPlayerId: "keeper3" },
      refusal: "mode_has_no_goalkeeper",
    },
  ] as const)("RN-052 RN-082: refuses $why", ({ input, refusal }) => {
    expect(change(input)).toEqual({ accepted: false, refusal })
  })

  it.each([
    { teamIds: ["red", "red"] },
    { match: { teamAId: "red", teamBId: "red" } },
    { players: [...EVERYONE, ...EVERYONE] },
    { assignments: [KEEPER_1_ON_A, { ...KEEPER_2_ON_B, slot: SIDE_A }] },
    { assignments: [KEEPER_1_ON_A, { ...KEEPER_1_ON_A, slot: SIDE_B }] },
    { assignments: [KEEPER_1_ON_A, { ...KEEPER_2_ON_B, slot: RED }] },
    {
      mode: "per_team",
      slot: RED,
      assignments: [{ ...KEEPER_1_ON_A, slot: { teamId: "white" } }],
    },
    { mode: "none", assignments: [KEEPER_1_ON_A] },
  ] as const)("RN-082: rejects malformed input %#", (malformed) => {
    expect(() => change({ inPlayerId: "keeper3", ...malformed })).toThrow(
      RangeError
    )
  })

  it("RN-052: does not touch the assignments it receives", () => {
    const assignments = [KEEPER_1_ON_A, KEEPER_2_ON_B]
    change({ assignments, inPlayerId: "keeper3" })
    expect(assignments).toEqual([KEEPER_1_ON_A, KEEPER_2_ON_B])
  })

  describe.each([
    { mode: "fixed", slots: [SIDE_A, SIDE_B] },
    { mode: "per_team", slots: THREE_TEAMS.map((teamId) => ({ teamId })) },
  ] as const)("any sequence of changes in $mode", ({ mode, slots }) => {
    it.each(Array.from({ length: 30 }, (_, seed) => seed))(
      "RN-082: leaves one person per slot and one slot per person (seed %i)",
      (seed) => {
        const random = seededRandom(seed)
        let assignments: readonly GoalkeeperAssignment[] = []
        let acceptedChanges = 0
        for (let step = 0; step < 200; step++) {
          const slot = pick<GoalkeeperSlot>(random, slots)
          const result = changeGoalkeeper({
            mode,
            teamIds: THREE_TEAMS,
            match: MATCH,
            players: shuffledSituations(random),
            assignments,
            slot,
            outPlayerId: someoneLeaving(random, assignments, slot),
            freedForTheLine: {
              playerId: pick(random, EVERYONE).id,
              isTeamShort: random.below(2) === 0,
            },
            inPlayerId: pick(random, EVERYONE).id,
            replacementId:
              random.below(2) === 0 ? pick(random, EVERYONE).id : undefined,
          })
          if (!result.accepted) continue
          acceptedChanges++
          assignments = result.assignments
          expectOnePersonPerSlot(assignments)
        }
        expect(acceptedChanges).toBeGreaterThan(10)
      }
    )
  })
})

function pick<T>(random: SeededRandom, items: readonly T[]): T {
  return items[random.below(items.length)] as T
}

function shuffledSituations(random: SeededRandom): SessionPlayer[] {
  const situations = random.shuffle(EVERYONE)
  return EVERYONE.map(({ id }, index) => ({
    ...(situations[index] as SessionPlayer),
    id,
  }))
}

function someoneLeaving(
  random: SeededRandom,
  assignments: readonly GoalkeeperAssignment[],
  slot: GoalkeeperSlot
): string | undefined {
  if (random.below(5) === 0) return pick(random, EVERYONE).id
  if (random.below(5) === 0) return undefined
  return assignments.find(
    (assignment) => JSON.stringify(assignment.slot) === JSON.stringify(slot)
  )?.playerId
}

function expectOnePersonPerSlot(
  assignments: readonly GoalkeeperAssignment[]
): void {
  const slots = assignments.map(({ slot }) => JSON.stringify(slot))
  const people = assignments.flatMap(({ playerId, replacementId }) =>
    replacementId === undefined ? [playerId] : [playerId, replacementId]
  )
  expect(new Set(slots).size).toBe(slots.length)
  expect(new Set(people).size).toBe(people.length)
}
