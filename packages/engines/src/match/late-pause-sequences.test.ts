import { describe, expect, it } from "vitest"
import { seededRandom, type SeededRandom } from "../draw/seeded-random.ts"
import { sessionElo } from "../elo/session-elo.ts"
import { rankScorers } from "../standings/rank-scorers.ts"
import { applyMatchCommand, type MatchCommand } from "./apply-match-command.ts"
import { endClock } from "./end-clock.ts"
import { withClock, withinPlayedTime } from "./late-pause.ts"
import { onField } from "./lineup.ts"
import { playedSeconds } from "./played-seconds.ts"
import { scoreOf } from "./score-of.ts"
import { stayAt } from "./stays.ts"
import { second } from "./testing/clocks.ts"
import { SQUAD, TEAMS, stateWith } from "./testing/states.ts"
import type { MatchState } from "./types.ts"
import { isLineupEvent } from "./lineup.ts"

const RUNS = 300
const PEOPLE = SQUAD.players.map(({ playerId }) => playerId)
const KEEPERS = ["kai", "keo", "kim"]

type Marked = Exclude<
  MatchCommand,
  { type: "pause" } | { type: "resume" } | { type: "assist" }
>

/** Something that happened at an instant that everybody in the pitch saw. */
interface Happened {
  readonly at: number
  readonly command: Marked
}

interface OfflinePause {
  readonly id: string
  readonly from: number
  readonly to: number
  /** When the server learns of it, and then of its end. */
  readonly arrivesAt: number
  readonly endArrivesAt: number
}

const pick = <T>(random: SeededRandom, items: readonly T[]): T =>
  items[random.below(items.length)]!

function randomPauses(random: SeededRandom, gap: number): OfflinePause[] {
  let free = 1 + random.below(200)
  return Array.from({ length: 1 + random.below(3) }, (_, index) => {
    const from = free + random.below(60)
    const to = from + random.below(90)
    const arrivesAt = to + random.below(120)
    const endArrivesAt = arrivesAt + random.below(gap + 1)
    free = endArrivesAt + 1
    return { id: `pause-${String(index)}`, from, to, arrivesAt, endArrivesAt }
  })
}

function randomCommand(
  random: SeededRandom,
  { stays, events }: MatchState,
  clientEventId: string,
  seen: { readonly playedS: number; readonly seenPauses: readonly string[] }
): Marked {
  const present = stays.filter(({ leftAtS }) => leftAtS === null)
  const line = present.filter(({ role }) => role === "outfield")
  const somebody = pick(random, present).playerId
  const recorded = { clientEventId, ...seen }
  switch (random.below(8)) {
    case 0:
      return { type: "own_goal", ...recorded, playerId: somebody }
    case 1:
      return {
        ...{ type: "missed_penalty", ...recorded, playerId: somebody },
        result: "saved",
      }
    case 2:
    case 3:
      return {
        ...{ type: "substitution", ...recorded, squad: SQUAD },
        ...{ reason: "none", isTemporary: true },
        outPlayerId: pick(random, line.length > 0 ? line : present).playerId,
        inPlayerId: pick(random, PEOPLE),
      }
    case 4:
    case 5: {
      const side = pick(random, ["a", "b"] as const)
      const teamId = side === "a" ? "A" : "B"
      const inGoal = present.find(
        (stay) => stay.role === "goalkeeper" && stay.teamId === teamId
      )
      return {
        ...{ type: "goalkeeper_change", ...recorded, squad: SQUAD },
        ...{ slot: { side }, inPlayerId: pick(random, KEEPERS) },
        outPlayerId: random.below(4) === 0 ? undefined : inGoal?.playerId,
      }
    }
    case 6:
      return {
        type: "undo",
        targetId: events.at(-1)?.clientEventId ?? clientEventId,
      }
    default: {
      const teamId = present.find((s) => s.playerId === somebody)?.teamId
      const mates = present.filter(
        (stay) => stay.teamId === teamId && stay.playerId !== somebody
      )
      return {
        ...{ type: "goal", ...recorded, playerId: somebody },
        isPenalty: false,
        assistPlayerId:
          mates.length > 0 ? pick(random, mates).playerId : undefined,
      }
    }
  }
}

const accept = (state: MatchState, command: MatchCommand, at: number) => {
  const change = applyMatchCommand(state, command, second(at))
  if (!change.accepted) {
    throw new Error(`${command.type} at ${String(at)}: ${change.refusal}`)
  }
  return change.state
}

const pauseCommands = (state: MatchState, { id, from, to }: OfflinePause) => {
  const playedS = playedSeconds(state.clock, second(from))
  const paused = { clientEventId: id, playedS }
  return [
    { type: "pause", ...paused },
    { type: "resume", ...paused, pausedForS: to - from },
  ] as const
}

/** Who scored, assisted or saved, but was not on the field in that second. */
const outOfTheField = ({ events, stays }: MatchState) =>
  events
    .filter((event) => !event.isVoided && !isLineupEvent(event))
    .flatMap(({ clientEventId, playerId, relatedPlayerId, minuteS }) =>
      [playerId, relatedPlayerId]
        .filter((id) => id !== null)
        .filter((id) => !stayAt(stays, id, minuteS))
        .map((id) => `${id} in ${clientEventId}`)
    )

/** Everything but the seconds, and what is counted from them. */
function outcomeOf({ events, stays, clock }: MatchState) {
  const { a, b } = scoreOf(events, TEAMS)
  const participations = stays.map((stay) => ({ ...stay, matchId: "match" }))
  const played = PEOPLE.filter((id) => stays.some((s) => s.playerId === id))
  return {
    score: { a, b },
    events: events.map((event) => ({ ...event, minuteS: null })),
    present: onField({ stays, events, clock }).map(
      ({ playerId, teamId, role }) => ({ playerId, teamId, role })
    ),
    scorers: rankScorers({
      matches: [{ id: "match", ...TEAMS, goalsA: a, goalsB: b }],
      participations,
      goals: events
        .filter(({ type }) => type === "goal" || type === "own_goal")
        .map(({ playerId, type, isVoided }) => ({
          ...{ playerId, isVoided, isOwnGoal: type === "own_goal" },
        })),
    }),
    elo: (["per_team", "fixed"] as const).map((goalkeeperMode) =>
      sessionElo({
        ...{ kFactor: 32, goalkeeperMode },
        players: played.map((id, index) => ({ id, elo: 1200 + index * 37 })),
        matches: [{ ...TEAMS, goalsA: a, goalsB: b, participations }],
      })
    ),
  }
}

function play(random: SeededRandom, gap: number) {
  let state = stateWith()
  const pauses = randomPauses(random, gap)
  const happened: Happened[] = []
  const last = pauses.at(-1)!.endArrivesAt + 60

  for (let at = 1; at <= last; at += 1) {
    for (const pause of pauses) {
      const [start, end] = pauseCommands(state, pause)
      if (pause.arrivesAt === at) state = accept(state, start, at)
      if (pause.endArrivesAt === at) {
        const before = state
        state = accept(state, { ...end, playedS: startOf(state, pause) }, at)
        expect(outcomeOf(state)).toEqual(outcomeOf(before))
        expect(outOfTheField(before)).toEqual([])
        expect(outOfTheField(state)).toEqual([])
      }
    }
    if (random.below(12) > 0) continue
    const seen = {
      playedS: playedSeconds(state.clock, second(at)),
      seenPauses: state.clock.pauses.map(({ clientEventId }) => clientEventId),
    }
    const command = randomCommand(random, state, `event-${String(at)}`, seen)
    const change = applyMatchCommand(state, command, second(at))
    if (!change.accepted) continue
    state = change.state
    happened.push({ at, command })
  }
  return { state, pauses, happened, last }
}

function startOf({ clock }: MatchState, { id }: OfflinePause): number {
  const paused = clock.pauses.find((pause) => pause.clientEventId === id)
  return playedSeconds(clock, paused!.pausedAt)
}

/** The same match, with everybody told of each pause at its own instant. */
function playOnTime(
  pauses: readonly OfflinePause[],
  happened: readonly Happened[]
): MatchState {
  const start = stateWith()
  const instants = [
    ...pauses.flatMap((pause) => [
      { at: pause.from, order: 0, pause, step: 0 as const },
      { at: pause.to, order: 1, pause, step: 1 as const },
    ]),
    ...happened.map((one) => ({ order: 2, ...one })),
  ].toSorted((one, other) => one.at - other.at || one.order - other.order)
  return instants.reduce((state, instant) => {
    if ("pause" in instant) {
      const { pause, step, at } = instant
      const command = pauseCommands(state, pause)[step]
      const playedS = step === 0 ? command.playedS : startOf(state, pause)
      return accept(state, { ...command, playedS }, at)
    }
    const { at, command } = instant
    if (command.type === "undo") return accept(state, command, at)
    const seen = {
      playedS: playedSeconds(state.clock, second(at)),
      seenPauses: state.clock.pauses.map(({ clientEventId }) => clientEventId),
    }
    return accept(state, { ...command, ...seen }, at)
  }, start)
}

describe("any match with pauses that arrive late", () => {
  it("ends with the seconds it would have had if they had arrived on time", () => {
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const { state, pauses, happened } = play(seededRandom(seed), 0)
      expect(state, `seed ${String(seed)}`).toEqual(
        playOnTime(pauses, happened)
      )
    }
  })

  it("keeps the score, the scorers, who is on the field and the ELO, also with changes while the pause is open", () => {
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const { state, last } = play(seededRandom(seed), 90)
      const playedS = playedSeconds(state.clock, second(last))
      for (const { enteredAtS, leftAtS } of state.stays) {
        expect(enteredAtS).toBeLessThanOrEqual(leftAtS ?? playedS)
        expect(leftAtS ?? 0).toBeLessThanOrEqual(playedS)
      }
    }
  })

  it("keeps them too when it ends paused, and when it is only shown", () => {
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const random = seededRandom(seed)
      const { state, last } = play(random, random.below(90))
      const late = last + random.below(60)
      const playedS = playedSeconds(state.clock, second(last - 40))
      const pause = { type: "pause", clientEventId: "last", playedS } as const
      const paused = accept(state, pause, late)
      const ended = withClock(paused, endClock(paused.clock, second(late + 9)))

      const { events, stays } = withinPlayedTime(paused)
      expect({ events, stays }).toEqual({
        ...{ events: ended.events, stays: ended.stays },
      })
      expect(outcomeOf(withinPlayedTime(paused))).toEqual(outcomeOf(paused))
      expect(outOfTheField(ended)).toEqual([])
      expect(outcomeOf({ ...ended, clock: paused.clock })).toEqual(
        outcomeOf(paused)
      )
    }
  })
})
