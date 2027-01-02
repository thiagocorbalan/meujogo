import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ReadLog } from "../../testing/read-log.js"
import { RunningMatch } from "../../testing/running-match.js"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { CloseSession } from "./application/close-session.js"
import { DescribeSession } from "./application/describe-session.js"
import { GetCurrentSession } from "./application/get-current-session.js"
import { GetDayRanking } from "./application/get-day-ranking.js"
import { GetMatch } from "./application/get-match.js"
import { GetSession } from "./application/get-session.js"
import { PreviewClosing } from "./application/preview-closing.js"
import type { CurrentSessionReader } from "./application/ports/current-session-reader.js"
import type { DayRankingReader } from "./application/ports/day-ranking-reader.js"

const session = { groupId: "racha", sessionId: TONIGHT }

let night: SessionsNight
let log: ReadLog

beforeEach(async () => {
  night = await SessionsNight.open()
  log = new ReadLog()
})
afterEach(() => night.close())

it("reads the match in one snapshot, and the clock before it", async () => {
  const { id: matchId } = await RunningMatch.start(night)
  const store = log.noting(night.store)

  const { serverNow } = await new GetMatch(
    log.snapshot,
    store,
    store,
    store,
    store,
    store,
    log.clockAt(NOON)
  ).execute({ ...session, matchId }, "mila")

  expect(serverNow).toEqual(NOON)
  expect(log.steps).toEqual([
    "now",
    "snapshot",
    "find",
    "read",
    "readSetup",
    "listParticipations",
    "findMatch",
    "listEvents",
    "listMatches",
    "over",
  ])
})

it("reads the ranking of the day in one snapshot, the stays, the pauses, the events and the previous nights once each", async () => {
  const { teamIds } = night.drawTeams()
  await night.play(teamIds, teamIds[0])
  await night.closeSession()
  const store = log.noting(night.store)
  const reader: DayRankingReader = {
    listSessionStays: async () => night.store.tables.participations,
    listSessionPauses: async () => new Map(),
    listSessionEvents: async () => new Map(),
    listPreviousNights: async () => [],
  }

  await new GetDayRanking(
    log.snapshot,
    ...([store, store, store, log.noting(reader), store, store] as const)
  ).execute(session)

  expect(log.steps).toEqual([
    ...["snapshot", "find", "findResult", "findPhotoKey", "listMatches"],
    ...["listSessionStays", "listSessionPauses", "listSessionEvents"],
    ...["listPreviousNights", "read", "over"],
  ])
})

describe("the closing", () => {
  async function playedNight() {
    const { teamIds } = night.drawTeams()
    await night.play(teamIds, teamIds[0])
    return log.noting(night.store)
  }

  it("is previewed in one snapshot", async () => {
    const store = await playedNight()

    await new PreviewClosing(
      log.snapshot,
      ...([store, store, store, store, store, store] as const)
    ).execute({ ...session, role: "admin" })

    expect(log.steps).toEqual([
      ...["snapshot", "find", "listMatches", "listStays", "read"],
      ...["listScoringEvents", "listUnratedIds", "over"],
    ])
  })

  it("does not read who is not rated for a moderator", async () => {
    const store = await playedNight()
    await night.closeSession()

    await new PreviewClosing(
      log.snapshot,
      ...([store, store, store, store, store, store] as const)
    ).execute({ ...session, role: "moderator" })

    expect(log.steps).toContain("findResult")
    expect(log.steps).not.toContain("listUnratedIds")
  })

  it("reads the ELO and the goals only after the session and who played are locked", async () => {
    const store = await playedNight()
    const { body } = await night.send("ana", "GET", "/closing-preview")

    await new CloseSession(
      ...([store, store, store, store, store, store, store, store] as const),
      log.clockAt(NOON),
      { publish: () => log.steps.push("publish") }
    ).execute({ ...session, role: "admin", standings: body.standings })

    expect(log.steps).toEqual([
      ...["run", "lock", "listMatches", "listStays", "lockAll"],
      ...["read", "listScoringEvents"],
      ...["saveStandings", "saveElo", "applyElo", "now", "closeSession"],
      "publish",
    ])
  })
})

describe("the session", () => {
  const DESCRIPTION = [
    ...["read", "listMatches", "listScoringEvents"],
    ...["readSetup", "readVestSet"],
  ]

  const describer = () => {
    const store = log.noting(night.store)
    return new DescribeSession(
      ...([store, store, store, store, store, store] as const),
      log.clockAt(NOON)
    )
  }

  it("is read with its description in one snapshot, and the clock before it", async () => {
    night.drawTeams()

    const { teams } = await new GetSession(
      log.snapshot,
      log.noting(night.store),
      describer(),
      log.clockAt(NOON)
    ).execute(session)

    expect(teams).toHaveLength(3)
    expect(log.steps).toEqual([
      ...["now", "snapshot", "find"],
      ...DESCRIPTION,
      "over",
    ])
  })

  it("is found and described in one snapshot when it is the current one, one read at a time", async () => {
    night.drawTeams()
    const found = await night.store.find(session)
    if (!found) throw new Error("No session")
    const reader: CurrentSessionReader = {
      listCandidates: async () => {
        await Promise.resolve()
        log.steps.push("candidates listed")
        return [found]
      },
      findLatestStart: async () => null,
      readConfig: async () => found.config,
    }

    const { session: current } = await new GetCurrentSession(
      log.snapshot,
      log.noting(reader),
      describer(),
      log.clockAt(NOON)
    ).execute("racha")

    expect(current?.teams).toHaveLength(3)
    expect(log.steps).toEqual([
      ...["now", "snapshot", "listCandidates", "candidates listed"],
      ...["findLatestStart", "readConfig"],
      ...DESCRIPTION,
      "over",
    ])
  })
})
