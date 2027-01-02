import type { PlayedMatch } from "@meujogo/engines"
import { describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { OpenSession } from "../domain/season-closing.js"
import {
  SeasonAlreadyClosedError,
  SeasonWithoutSessionsError,
  SessionInProgressError,
} from "../domain/season-errors.js"
import type { SeasonPlayer } from "../domain/season-player.js"
import type { NewSeason, Season, SeasonRef } from "../domain/season.js"
import { CloseSeason } from "./close-season.js"
import { GetSeasonRanking } from "./get-season-ranking.js"
import type { SeasonSnapshot } from "./ports/season-snapshot-store.js"
import { PreviewSeasonClosing } from "./preview-season-closing.js"
import { SeasonNumbersReader } from "./season-numbers.js"

const REF = { groupId: "racha", seasonId: "2026" }
const NOW = new Date("2027-01-01T01:00:00Z")

function player(id: string, changes: Partial<SeasonPlayer> = {}): SeasonPlayer {
  return {
    id,
    userId: null,
    name: id,
    nickname: null,
    avatarKey: null,
    position: "outfield",
    type: "regular",
    status: "active",
    elo: 1200,
    ...changes,
  }
}

/** Each letter of a side is a player, and each one of `goals` a goal of who has it. */
function match(
  id: string,
  sideA: string,
  sideB: string,
  goals = ""
): PlayedMatch {
  const stays = (players: string, teamId: string) =>
    [...players].map((playerId) => ({
      ...{ playerId, teamId, role: "outfield" as const },
      ...{ enteredAtS: 0, leftAtS: 600 },
    }))
  const inA = [...goals].filter((scorer) => sideA.includes(scorer)).length
  return {
    id,
    teamAId: "A",
    teamBId: "B",
    goalsA: inA,
    goalsB: goals.length - inA,
    playedS: 600,
    stays: [...stays(sideA, "A"), ...stays(sideB, "B")],
    events: [...goals].map((playerId, index) => ({
      type: "goal",
      clientEventId: `${id}-${String(index)}`,
      minuteS: index,
      teamId: sideA.includes(playerId) ? "A" : "B",
      playerId,
      relatedPlayerId: null,
      isPenalty: false,
      isVoided: false,
    })),
  }
}

class InMemorySeasons {
  seasons: Season[] = [
    {
      ...{ id: "2026", name: "2026", startsOn: "2026-01-10", endsOn: null },
      ...{ status: "open", closedSessions: 1 },
    },
  ]
  matches: PlayedMatch[] = []
  players: SeasonPlayer[] = []
  open: OpenSession[] = []
  snapshots: SeasonSnapshot[] = []
  moved: readonly string[] = []
  readonly log: string[] = []

  constructor(changes: Partial<InMemorySeasons> = {}) {
    Object.assign(this, changes)
  }

  async run<Result>(work: () => Promise<Result>) {
    this.log.push("begin")
    return work()
  }
  inSnapshot<Result>(work: () => Promise<Result>) {
    return work()
  }
  async findSeason({ groupId, seasonId }: SeasonRef) {
    this.log.push("findSeason")
    if (groupId !== REF.groupId) return null
    return this.seasons.find(({ id }) => id === seasonId) ?? null
  }
  async listOpenSessions() {
    return this.open
  }
  async listMatches() {
    this.log.push("listMatches")
    return this.matches
  }
  async listPlayers() {
    return this.players
  }
  async listSnapshots() {
    return this.snapshots
  }
  async saveSnapshots(_ref: SeasonRef, rows: readonly SeasonSnapshot[]) {
    this.log.push("saveSnapshots")
    this.snapshots = [...rows]
  }
  async lockGroup() {
    this.log.push("lockGroup")
  }
  async lockSeason({ groupId, seasonId }: SeasonRef) {
    this.log.push("lockSeason")
    if (groupId !== REF.groupId) return null
    return this.seasons.find(({ id }) => id === seasonId)?.status ?? null
  }
  async lockOpenSessions() {
    this.log.push("lockOpenSessions")
    return this.open
  }
  async closeSeason({ seasonId }: SeasonRef, endsOn: string) {
    this.log.push("closeSeason")
    this.seasons = this.seasons.map((season) =>
      season.id === seasonId ? { ...season, endsOn, status: "closed" } : season
    )
  }
  async openSeason(_groupId: string, { name, startsOn }: NewSeason) {
    this.log.push("openSeason")
    const opened: Season = {
      ...{ id: "next", name, startsOn, endsOn: null },
      ...{ status: "open", closedSessions: 0 },
    }
    this.seasons.push(opened)
    return opened
  }
  async moveSessions(
    _ref: SeasonRef,
    _toSeasonId: string,
    sessionIds: readonly string[]
  ) {
    this.log.push("moveSessions")
    this.moved = sessionIds
  }
  async findNextSeason() {
    return this.seasons.find(({ id }) => id === "next") ?? null
  }

  ranking(includeGuests = false, ref = REF) {
    return new GetSeasonRanking(
      this,
      this,
      new SeasonNumbersReader(this),
      this,
      this
    ).execute({ ...ref, includeGuests })
  }
  preview(ref = REF) {
    return new PreviewSeasonClosing(
      this,
      this,
      new SeasonNumbersReader(this),
      () => NOW
    ).execute(ref)
  }
  close(nextName = "2027", ref = REF) {
    return new CloseSeason(
      this,
      this,
      this,
      new SeasonNumbersReader(this),
      this,
      () => NOW
    ).execute({ ...ref, nextName })
  }
}

const GUEST = player("g", { type: "guest" })
/** The guest has the best numbers, then `a`, `b` and, last, `c`. */
const withGuestAhead = () =>
  new InMemorySeasons({
    players: [player("a"), player("b"), player("c"), GUEST],
    matches: [match("m1", "ga", "bc", "gga"), match("m2", "g", "cb", "gbb")],
  })

const placesOf = (
  standings: readonly { playerId: string; position: number }[]
) => standings.map(({ playerId, position }) => [playerId, position])

describe("GetSeasonRanking", () => {
  const store = () =>
    new InMemorySeasons({
      players: [player("a"), player("b"), player("c"), GUEST],
      matches: [
        match("m1", "ga", "bc", "gga"),
        match("m2", "ga", "b", "gb"),
        match("m3", "g", "b", "gg"),
      ],
    })

  it("hides the guests by default, and counts the positions without them (RN-037)", async () => {
    const { standings, championIds } = await store().ranking()

    expect(placesOf(standings)).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ])
    expect(championIds).toBeNull()
  })

  it("counts the positions again with the guests (RN-037)", async () => {
    const { standings } = await store().ranking(true)

    expect(placesOf(standings)).toEqual([
      ["g", 1],
      ["a", 2],
      ["b", 3],
      ["c", 4],
    ])
    expect(standings[0]).toMatchObject({
      ...{ points: 7, matches: 3, wins: 2, draws: 1, losses: 0, goals: 5 },
      player: GUEST,
    })
  })

  it("leaves out who did not play, and is empty without matches", async () => {
    const { standings } = await new InMemorySeasons({
      players: [player("a")],
    }).ranking()

    expect(standings).toEqual([])
  })

  it("answers 404 to a season of another group or that does not exist (RN-002)", async () => {
    await expect(
      store().ranking(false, { ...REF, groupId: "other" })
    ).rejects.toThrow(NotFoundError)
    await expect(
      store().ranking(false, { ...REF, seasonId: "2020" })
    ).rejects.toThrow(NotFoundError)
  })

  it("reads a closed season as it was saved, whatever happens later to the player", async () => {
    const closed = store()
    await closed.close()
    closed.matches = []
    closed.players = [
      player("a", { status: "inactive" }),
      player("b"),
      player("c"),
      GUEST,
    ]

    const { standings, championIds } = await closed.ranking()

    expect(closed.log.filter((entry) => entry === "listMatches")).toHaveLength(
      1
    )
    expect(placesOf(standings)).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ])
    expect(championIds).toEqual(["a"])
    expect(placesOf((await closed.ranking(true)).standings)).toEqual([
      ["g", 1],
      ["a", 2],
      ["b", 3],
      ["c", 4],
    ])
  })
})

describe("who is not active", () => {
  const store = () =>
    new InMemorySeasons({
      players: [
        player("i", { status: "injured" }),
        player("o", { status: "inactive" }),
        player("a"),
        GUEST,
        player("h", { type: "guest", status: "injured" }),
        player("z", { type: "guest", status: "inactive" }),
      ],
      // The numbers say `o` and `z`, `g`, `h`, `i` and, last, `a`.
      matches: [match("m1", "ozghi", "a", "ooozzzgghhi")],
    })

  it("lists the injured one and no one inactive, and the guests only when asked for", async () => {
    expect(placesOf((await store().ranking()).standings)).toEqual([
      ["i", 1],
      ["a", 2],
    ])
    expect(placesOf((await store().ranking(true)).standings)).toEqual([
      ["g", 1],
      ["h", 1],
      ["i", 3],
      ["a", 4],
    ])
  })

  it("lets the injured one be champion and top scorer, and no guest nor inactive one", async () => {
    await expect(store().preview()).resolves.toMatchObject({
      champions: [{ playerId: "i", position: 1 }],
      topScorers: [{ player: { id: "i" }, goals: 1 }],
      goals: 11,
    })
  })

  it("keeps the numbers of everyone, with a place only for who was in the list", async () => {
    const closed = store()

    await closed.close()

    expect(
      closed.snapshots.map(({ playerId, position, isChampion, goals }) => [
        ...[playerId, position, isChampion, goals],
      ])
    ).toEqual([
      ["a", 2, false, 0],
      ["g", null, false, 2],
      ["h", null, false, 2],
      ["i", 1, true, 1],
      ["o", null, false, 3],
      ["z", null, false, 3],
    ])
    expect(placesOf((await closed.ranking(true)).standings)).toEqual([
      ["g", 1],
      ["h", 1],
      ["i", 3],
      ["a", 4],
    ])
  })

  it.each([
    ["a guest becomes a regular", "g", { type: "regular" }],
    ["a regular becomes a guest", "a", { type: "guest" }],
    [
      "an inactive one becomes an active guest",
      "o",
      { type: "guest", status: "active" },
    ],
    ["an inactive one comes back", "o", { status: "active" }],
    ["a guest becomes inactive", "g", { status: "inactive" }],
    ["an inactive guest comes back", "z", { status: "active" }],
  ] as const)(
    "changes neither list of a closed season when %s",
    async (_change, id, changes) => {
      const closed = store()
      await closed.close()
      closed.players = closed.players.map((one) =>
        one.id === id ? { ...one, ...changes } : one
      )

      const byDefault = await closed.ranking()
      const withGuests = await closed.ranking(true)

      expect(placesOf(byDefault.standings)).toEqual([
        ["i", 1],
        ["a", 2],
      ])
      expect(placesOf(withGuests.standings)).toEqual([
        ["g", 1],
        ["h", 1],
        ["i", 3],
        ["a", 4],
      ])
      expect(byDefault.championIds).toEqual(["i"])
      expect(withGuests.championIds).toEqual(["i"])
    }
  )

  it("keeps the ties of both lists of a closed season", async () => {
    const closed = withGuestAhead()
    closed.matches = [match("m1", "gab", "c", "gab")]
    await closed.close()

    expect(placesOf((await closed.ranking()).standings)).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 3],
    ])
    expect(placesOf((await closed.ranking(true)).standings)).toEqual([
      ["a", 1],
      ["b", 1],
      ["g", 1],
      ["c", 4],
    ])
  })
})

describe("PreviewSeasonClosing (UC-26)", () => {
  it("sums the season up", async () => {
    const store = withGuestAhead()
    store.matches = [
      match("m1", "ga", "bc", "ggab"),
      match("m2", "a", "bc", "aa"),
    ]
    store.open = [
      { id: "s1", status: "preparing" },
      { id: "s2", status: "drawn" },
    ]
    store.seasons = store.seasons.map((season) => ({
      ...season,
      closedSessions: 4,
    }))

    const preview = await store.preview()

    expect(preview).toMatchObject({
      champions: [{ playerId: "a", position: 1, points: 6 }],
      topScorers: [{ player: { id: "a" }, goals: 3 }],
      ...{ sessions: 4, matches: 2, goals: 6, movingSessions: 2 },
      ...{ suggestedName: "2027", blockedBy: null },
    })
  })

  it("says what blocks the closing, without failing", async () => {
    const store = withGuestAhead()
    store.open = [{ id: "s1", status: "in_progress" }]

    await expect(store.preview()).resolves.toMatchObject({
      blockedBy: "session_in_progress",
      movingSessions: 0,
    })
  })

  it("breaks a tie in goals by fewer matches and then by more wins (RN-104)", async () => {
    const store = withGuestAhead()
    store.matches = [
      match("m1", "a", "b", "a"),
      match("m2", "a", "c", "c"),
      match("m3", "b", "c", "b"),
      match("m4", "g", "b"),
    ]
    // `a` and `c` have two matches and one win each, and `b` has three matches.
    await expect(store.preview()).resolves.toMatchObject({
      topScorers: [
        { player: { id: "a" }, goals: 1 },
        { player: { id: "c" }, goals: 1 },
      ],
    })

    store.matches = [match("m1", "a", "b", "ab"), match("m2", "c", "g", "c")]
    await expect(store.preview()).resolves.toMatchObject({
      topScorers: [{ player: { id: "c" }, goals: 1 }],
    })
  })

  it("has no scorer in a season without goals", async () => {
    const store = withGuestAhead()
    store.matches = [match("m1", "a", "b")]

    await expect(store.preview()).resolves.toMatchObject({ topScorers: [] })
  })

  it("refuses a season already closed, and one of another group", async () => {
    const store = withGuestAhead()
    await expect(store.preview({ ...REF, groupId: "other" })).rejects.toThrow(
      NotFoundError
    )
    await store.close()

    await expect(store.preview()).rejects.toThrow(SeasonAlreadyClosedError)
  })
})

describe("CloseSeason (RN-131)", () => {
  it("locks the group, the season and the sessions, in this order, before reading anything", async () => {
    const store = withGuestAhead()

    await store.close()

    expect(store.log).toEqual([
      ...["begin", "lockGroup", "lockSeason", "lockOpenSessions"],
      ...["findSeason", "listMatches", "saveSnapshots"],
      ...["closeSeason", "openSeason", "moveSessions"],
    ])
  })

  it("starts the next season on the day of the closing, in São Paulo", async () => {
    const store = withGuestAhead()

    await expect(store.close("Verão")).resolves.toEqual({
      ...{ id: "next", name: "Verão", startsOn: "2026-12-31", endsOn: null },
      ...{ status: "open", closedSessions: 0 },
    })
    expect(store.seasons[0]).toMatchObject({
      status: "closed",
      endsOn: "2026-12-31",
    })
  })

  it("keeps the numbers of everyone who played, and no place for a guest (RN-037, RN-228)", async () => {
    const store = withGuestAhead()
    store.players.push(player("bench"))
    store.matches = [match("m1", "ga", "bc", "gga")]

    await store.close()

    expect(
      store.snapshots.map((saved) => [
        ...[saved.playerId, saved.position, saved.positionWithGuests],
        saved.isChampion,
      ])
    ).toEqual([
      ["a", 1, 2, true],
      ["b", 2, 3, false],
      ["c", 2, 3, false],
      ["g", null, 1, false],
    ])
    expect(store.snapshots[0]).toEqual({
      ...{ playerId: "a", position: 1, positionWithGuests: 2 },
      ...{ isChampion: true, elo: 1200 },
      ...{ points: 3, matches: 1, wins: 1, draws: 0, losses: 0 },
      ...{ goals: 1, assists: 0 },
    })
  })

  it("shares the title between who ties in everything (RN-228)", async () => {
    const store = withGuestAhead()
    store.matches = [match("m1", "ab", "c", "ab")]

    await store.close()

    expect(
      store.snapshots
        .filter(({ isChampion }) => isChampion)
        .map(({ playerId, position }) => [playerId, position])
    ).toEqual([
      ["a", 1],
      ["b", 1],
    ])
  })

  it("has no champion when only guests played", async () => {
    const store = withGuestAhead()
    store.players.push(player("h", { type: "guest" }))
    store.matches = [match("m1", "g", "h", "g")]

    await store.close()

    expect(store.snapshots).toHaveLength(2)
    expect(store.snapshots.some(({ isChampion }) => isChampion)).toBe(false)
  })

  it("takes along only the sessions that have not started", async () => {
    const store = withGuestAhead()
    store.open = [
      { id: "s1", status: "preparing" },
      { id: "s2", status: "drawn" },
    ]

    await store.close()

    expect(store.moved).toEqual(["s1", "s2"])
  })

  it("answers the next season to who closes again, without writing or asking anything", async () => {
    const store = withGuestAhead()
    const next = await store.close("2027")
    store.log.length = 0

    await expect(store.close("Outro nome")).resolves.toEqual(next)
    expect(store.log).toEqual(["begin", "lockGroup", "lockSeason"])
  })

  it.each([
    [[{ id: "s1", status: "in_progress" }], 1, SessionInProgressError],
    [[], 0, SeasonWithoutSessionsError],
  ] as const)(
    "is refused with %j open and %i closed, and writes nothing",
    async (open, closedSessions, error) => {
      const store = withGuestAhead()
      store.open = [...open]
      store.seasons = store.seasons.map((season) => ({
        ...season,
        closedSessions,
      }))

      await expect(store.close()).rejects.toThrow(error)
      expect(store.log.at(-1)).toBe("findSeason")
    }
  )

  it("answers 404 to a season of another group (RN-002)", async () => {
    const store = withGuestAhead()

    await expect(
      store.close("2027", { ...REF, groupId: "other" })
    ).rejects.toThrow(NotFoundError)
    expect(store.log.at(-1)).toBe("lockSeason")
  })
})
