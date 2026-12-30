import { describe, expect, it } from "vitest"
import { assignGoalkeepers } from "./assign-goalkeepers.ts"
import type { AssignGoalkeepersInput } from "./assign-goalkeepers.ts"
import { EVERYONE, MATCH, THREE_TEAMS } from "./testing/night.ts"
import type { GoalkeeperMode, GoalkeeperRequest } from "./types.ts"

const SIDE_A = { side: "a" } as const
const SIDE_B = { side: "b" } as const
const RED = { teamId: "red" }
const BLUE = { teamId: "blue" }
const GREEN = { teamId: "green" }

function assign(
  mode: GoalkeeperMode,
  requests: GoalkeeperRequest[],
  overrides: Partial<AssignGoalkeepersInput> = {}
) {
  return assignGoalkeepers({
    mode,
    teamIds: THREE_TEAMS,
    match: MATCH,
    players: EVERYONE,
    requests,
    firstMatchStarted: false,
    ...overrides,
  })
}

describe("assignGoalkeepers", () => {
  it("RN-050: fixed gives each side its goalkeeper", () => {
    expect(
      assign("fixed", [
        { slot: SIDE_A, playerId: "keeper1" },
        { slot: SIDE_B, playerId: "keeper2" },
      ])
    ).toEqual({
      accepted: true,
      assignments: [
        { slot: SIDE_A, playerId: "keeper1", isImprovised: false },
        { slot: SIDE_B, playerId: "keeper2", isImprovised: false },
      ],
      missing: [],
    })
  })

  it("RN-050: per_team gives each team its goalkeeper, even a waiting one", () => {
    expect(
      assign("per_team", [
        { slot: RED, playerId: "keeper1" },
        { slot: BLUE, playerId: "keeper2" },
        { slot: GREEN, playerId: "keeper3" },
      ])
    ).toEqual({
      accepted: true,
      assignments: [
        { slot: RED, playerId: "keeper1", isImprovised: false },
        { slot: BLUE, playerId: "keeper2", isImprovised: false },
        { slot: GREEN, playerId: "keeper3", isImprovised: false },
      ],
      missing: [],
    })
  })

  it("RN-050: none has nothing to assign and nothing missing", () => {
    expect(assign("none", [])).toEqual({
      accepted: true,
      assignments: [],
      missing: [],
    })
  })

  it("RN-050: none refuses a goalkeeper", () => {
    expect(assign("none", [{ slot: SIDE_A, playerId: "keeper1" }])).toEqual({
      accepted: false,
      refusal: "mode_has_no_goalkeeper",
      slot: SIDE_A,
    })
  })

  it.each([
    { mode: "fixed", requests: [], missing: [SIDE_A, SIDE_B] },
    {
      mode: "fixed",
      requests: [{ slot: SIDE_B, playerId: "keeper1" }],
      missing: [SIDE_A],
    },
    {
      mode: "per_team",
      requests: [{ slot: BLUE, playerId: "keeper1" }],
      missing: [RED, GREEN],
    },
  ] as const)(
    "RN-053: $mode accepts $requests.length goalkeepers and lists the empty slots",
    ({ mode, requests, missing }) => {
      expect(assign(mode, [...requests])).toMatchObject({
        accepted: true,
        missing,
      })
    }
  )

  it("RN-053: a guest comes from a waiting team and is improvised", () => {
    expect(
      assign("fixed", [{ slot: SIDE_A, playerId: "green1" }])
    ).toMatchObject({
      accepted: true,
      assignments: [{ slot: SIDE_A, playerId: "green1", isImprovised: true }],
    })
  })

  it.each([
    { mode: "fixed", slot: SIDE_B, replacementId: "green1" },
    { mode: "fixed", slot: SIDE_B, replacementId: "queue1" },
    { mode: "per_team", slot: BLUE, replacementId: "queue1" },
  ] as const)(
    "RN-053: in $mode a field player goes to the own goal and $replacementId takes the line",
    ({ mode, slot, replacementId }) => {
      expect(
        assign(mode, [{ slot, playerId: "blue1", replacementId }])
      ).toMatchObject({
        accepted: true,
        assignments: [
          { slot, playerId: "blue1", replacementId, isImprovised: true },
        ],
      })
    }
  )

  it.each([
    {
      why: "a team in fixed",
      mode: "fixed",
      requests: [{ slot: RED, playerId: "keeper1" }],
      refusal: "unknown_slot",
    },
    {
      why: "a side in per_team",
      mode: "per_team",
      requests: [{ slot: SIDE_A, playerId: "keeper1" }],
      refusal: "unknown_slot",
    },
    {
      why: "a team of another night",
      mode: "per_team",
      requests: [{ slot: { teamId: "white" }, playerId: "keeper1" }],
      refusal: "unknown_slot",
    },
    {
      why: "a second goalkeeper on one side",
      mode: "fixed",
      requests: [
        { slot: SIDE_A, playerId: "keeper1" },
        { slot: SIDE_A, playerId: "keeper2" },
      ],
      refusal: "slot_taken",
    },
    {
      why: "a second goalkeeper on one team",
      mode: "per_team",
      requests: [
        { slot: RED, playerId: "keeper1" },
        { slot: RED, playerId: "keeper2" },
      ],
      refusal: "slot_taken",
    },
    {
      why: "one goalkeeper on both sides",
      mode: "fixed",
      requests: [
        { slot: SIDE_A, playerId: "keeper1" },
        { slot: SIDE_B, playerId: "keeper1" },
      ],
      refusal: "player_repeated",
    },
    {
      why: "one goalkeeper on two teams",
      mode: "per_team",
      requests: [
        { slot: RED, playerId: "keeper1" },
        { slot: GREEN, playerId: "keeper1" },
      ],
      refusal: "player_repeated",
    },
    {
      why: "one replacement for two field players",
      mode: "fixed",
      requests: [
        { slot: SIDE_A, playerId: "red1", replacementId: "queue1" },
        { slot: SIDE_B, playerId: "blue1", replacementId: "queue1" },
      ],
      refusal: "player_repeated",
    },
    {
      why: "a guest who already replaces a field player",
      mode: "fixed",
      requests: [
        { slot: SIDE_A, playerId: "red1", replacementId: "green1" },
        { slot: SIDE_B, playerId: "green1" },
      ],
      refusal: "player_repeated",
    },
    {
      why: "a player as the own replacement",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "red1", replacementId: "red1" }],
      refusal: "player_repeated",
    },
    {
      why: "an unavailable player",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "injured" }],
      refusal: "player_unavailable",
    },
    {
      why: "an unknown player",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "nobody" }],
      refusal: "player_unavailable",
    },
    {
      why: "a guest from the queue",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "queue1" }],
      refusal: "player_unavailable",
    },
    {
      why: "a field player of the other side",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "blue1", replacementId: "queue1" }],
      refusal: "player_unavailable",
    },
    {
      why: "a guest for a team that is not playing",
      mode: "per_team",
      requests: [{ slot: GREEN, playerId: "green1" }],
      refusal: "player_unavailable",
    },
    {
      why: "a field player without a replacement",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "red1" }],
      refusal: "replacement_required",
    },
    {
      why: "a replacement who is already on the field",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "red1", replacementId: "red2" }],
      refusal: "replacement_unavailable",
    },
    {
      why: "a goalkeeper as the replacement",
      mode: "fixed",
      requests: [{ slot: SIDE_A, playerId: "red1", replacementId: "keeper1" }],
      refusal: "replacement_unavailable",
    },
    {
      why: "a replacement when nobody left the line",
      mode: "fixed",
      requests: [
        { slot: SIDE_A, playerId: "keeper1", replacementId: "queue1" },
      ],
      refusal: "replacement_unavailable",
    },
  ] as const)("RN-050 RN-053: refuses $why", ({ mode, requests, refusal }) => {
    expect(assign(mode, [...requests])).toEqual({
      accepted: false,
      refusal,
      slot: requests.at(-1)?.slot,
    })
  })

  it("RN-053: the refusal names the slot at fault, not the ones around it", () => {
    expect(
      assign("per_team", [
        { slot: RED, playerId: "keeper1" },
        { slot: BLUE, playerId: "injured" },
        { slot: GREEN, playerId: "keeper3" },
      ])
    ).toEqual({
      accepted: false,
      refusal: "player_unavailable",
      slot: BLUE,
    })
  })

  it.each(["fixed", "per_team", "none"] as const)(
    "RN-051: %s is locked once the first match starts",
    (mode) => {
      expect(assign(mode, [], { firstMatchStarted: true })).toEqual({
        accepted: false,
        refusal: "locked",
      })
    }
  )

  it.each([
    { teamIds: ["red", "blue", "blue"] },
    { players: [...EVERYONE, ...EVERYONE] },
    { match: { teamAId: "red", teamBId: "red" } },
    { match: { teamAId: "red", teamBId: "white" } },
  ])("RN-050: rejects malformed input %#", (malformed) => {
    expect(() => assign("fixed", [], malformed)).toThrow(RangeError)
  })
})
