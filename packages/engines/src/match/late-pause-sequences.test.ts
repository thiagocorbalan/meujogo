import { describe, expect, it } from "vitest"
import { seededRandom, type SeededRandom } from "../draw/seeded-random.ts"
import { sessionElo } from "../elo/session-elo.ts"
import { rankScorers } from "../standings/rank-scorers.ts"
import { addLateGoal } from "./add-late-goal.ts"
import { applyMatchCommand, type MatchCommand } from "./apply-match-command.ts"
import { correctEvent } from "./correct-event.ts"
import { endClock } from "./end-clock.ts"
import { withClock, withinPlayedTime, withoutPause } from "./late-pause.ts"
import { isLineupEvent, onField } from "./lineup.ts"
import { playedSeconds } from "./played-seconds.ts"
import { scoreOf } from "./score-of.ts"
import { stayAt } from "./stays.ts"
import { second } from "./testing/clocks.ts"
import { SQUAD, TEAMS, stateWith } from "./testing/states.ts"
import type { MatchChange, MatchEvent, MatchState } from "./types.ts"

const RUNS = 300
const SEEDS_PER_TEST = 60
const SEED_BLOCKS = Array.from(
  { length: RUNS / SEEDS_PER_TEST },
  (_, index) => ({
    first: index * SEEDS_PER_TEST + 1,
    last: (index + 1) * SEEDS_PER_TEST,
  })
)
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

const pauseCommand = ({ clock }: MatchState, { id, from }: OfflinePause) => {
  const playedS = playedSeconds(clock, second(from))
  return { type: "pause", clientEventId: id, playedS } as const
}

const resumeCommand = ({ clock }: MatchState, pause: OfflinePause) => {
  const { id, from, to } = pause
  const paused = clock.pauses.find((one) => one.clientEventId === id)
  const playedS = playedSeconds(clock, paused!.pausedAt)
  const pausedForS = to - from
  return { type: "resume", clientEventId: id, playedS, pausedForS } as const
}

/** Who scored, assisted or saved, but was not on the field in that second. */
const outOfTheField = ({ events, stays }: MatchState) =>
  events
    .filter((event) => !event.isVoided && !isLineupEvent(event))
    .flatMap(({ clientEventId, playerId, relatedPlayerId, minuteS, teamId }) =>
      [playerId, relatedPlayerId]
        .filter((id) => id !== null)
        .filter((id) => {
          const own = stays.filter(
            (stay) => id !== playerId || stay.teamId === teamId
          )
          return !stayAt(own, id, minuteS)
        })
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
      if (pause.arrivesAt === at) {
        state = accept(state, pauseCommand(state, pause), at)
      }
      if (pause.endArrivesAt === at) {
        const before = state
        state = accept(state, resumeCommand(state, pause), at)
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

/** The same match, with everybody told of each pause at its own instant. */
function playOnTime(
  pauses: readonly OfflinePause[],
  happened: readonly Happened[]
): MatchState {
  const start = stateWith()
  const instants = [
    ...pauses.flatMap((pause) => [
      { at: pause.from, order: 0, pause, commandOf: pauseCommand },
      { at: pause.to, order: 1, pause, commandOf: resumeCommand },
    ]),
    ...happened.map((one) => ({ order: 2, ...one })),
  ].toSorted((one, other) => one.at - other.at || one.order - other.order)
  return instants.reduce((state, instant) => {
    if ("pause" in instant) {
      const { pause, commandOf, at } = instant
      return accept(state, commandOf(state, pause), at)
    }
    const { at, command } = instant
    if (command.type === "undo") return accept(state, command, at)
    const seen = {
      playedS: playedSeconds(state.clock, second(at)),
      seenPauses: state.clock.pauses.map(({ clientEventId }) => clientEventId),
    }
    const marked = accept(state, { ...command, ...seen }, at)
    expect(withinPlayedTime(marked).events.at(-1)?.minuteS).toBe(seen.playedS)
    return marked
  }, start)
}

/** What people saw when they marked it, whatever the server makes of it. */
interface Counted {
  readonly teamId: string
  readonly type: MatchEvent["type"]
}

const PLAYED = ["goal", "own_goal", "missed_penalty"]

/** For whom each accepted event counts, as it was marked. */
class Book {
  private readonly marked = new Map<string, Counted>()

  add(id: string, one: Counted) {
    this.marked.set(id, one)
  }

  remove(id: string) {
    this.marked.delete(id)
  }

  score() {
    const goalsFor = (teamId: string) =>
      [...this.marked.values()].filter(({ type, ...one }) =>
        type === "goal"
          ? one.teamId === teamId
          : type === "own_goal" && one.teamId !== teamId
      ).length
    return { a: goalsFor("A"), b: goalsFor("B") }
  }
}

const teamShown = (state: MatchState, playerId: string, minuteS: number) => {
  const { stays } = withinPlayedTime(state)
  return stayAt(stays, playerId, minuteS)?.teamId
}

function expectPossible(state: MatchState, book: Book, at: number) {
  const { stays, events, clock } = state
  const open = clock.pauses.find(({ resumedAt }) => resumedAt === null)
  const recordedClock = open ? withoutPause(clock, open) : clock
  const playedS = playedSeconds(recordedClock, second(at))
  const shown = withinPlayedTime(state)
  // Without an open pause, what is shown is the very same match.
  const states = shown === state ? [state] : [state, shown]
  const outOfOrder = PEOPLE.filter((playerId) => {
    const seconds = stays
      .filter((stay) => stay.playerId === playerId)
      .flatMap(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS ?? playedS])
    return [...seconds, playedS].some(
      (one, index) => one < (seconds[index - 1] ?? 0)
    )
  })
  expect({
    score: scoreOf(events, TEAMS),
    out: states.flatMap(outOfTheField),
    notPlayed: events.filter(({ minuteS }) => (minuteS ?? 0) > playedS),
    outOfOrder,
  }).toEqual({ score: book.score(), out: [], notPlayed: [], outOfOrder: [] })
}

/** With devices that miss pauses, goals that take long to arrive, and an admin who corrects. */
function playWithEverybody(random: SeededRandom) {
  let state = stateWith()
  const book = new Book()
  const pauses = randomPauses(random, 90)
  const onTheWay: {
    readonly arrivesAt: number
    readonly command: Marked
    readonly teamId: string
    /** How many events there were when it was marked. */
    readonly after: number
  }[] = []
  const last = pauses.at(-1)!.endArrivesAt + 200
  const counts = { delayed: 0, refused: 0, corrected: 0, late: 0, assisted: 0 }

  const take = (change: MatchChange, at: number, teamId?: string) => {
    if (!change.accepted) return false
    const known = new Set(state.events.map((one) => one.clientEventId))
    const added = change.state.events.find((e) => !known.has(e.clientEventId))
    state = change.state
    for (const { clientEventId, isVoided } of state.events) {
      if (isVoided) book.remove(clientEventId)
    }
    if (added && PLAYED.includes(added.type)) {
      book.add(added.clientEventId, { type: added.type, teamId: teamId ?? "?" })
    }
    expectPossible(state, book, at)
    return true
  }

  for (let at = 1; at <= last; at += 1) {
    for (const pause of pauses) {
      if (pause.arrivesAt === at) {
        state = accept(state, pauseCommand(state, pause), at)
      }
      if (pause.endArrivesAt === at) {
        const before = outcomeOf(state)
        state = accept(state, resumeCommand(state, pause), at)
        const { clock } = state
        const received = clock.pauses.map((one) =>
          one.clientEventId === pause.id
            ? { ...one, resumeReceivedAt: second(at) }
            : one
        )
        state = { ...state, clock: { ...clock, pauses: received } }
        expect(outcomeOf(state)).toEqual(before)
        expectPossible(state, book, at)
      }
    }
    for (const { command, teamId, after } of onTheWay.filter(
      ({ arrivesAt }) => arrivesAt === at
    )) {
      counts.delayed += 1
      if (take(applyMatchCommand(state, command, second(at)), at, teamId)) {
        continue
      }
      counts.refused += 1
      // Only when it cannot be told for which team it was, or when somebody else changed
      // or undid who was on the field in the meantime.
      const { playerId, assistPlayerId } = {
        ...{ playerId: undefined, assistPlayerId: undefined },
        ...command,
      }
      const teams = state.stays
        .filter((s) => s.playerId === playerId || s.playerId === assistPlayerId)
        .map((stay) => stay.teamId)
      const hasChanged = state.events
        .filter((event, index) => event.isVoided || index >= after)
        .filter(isLineupEvent)
        .some((event) =>
          [event.playerId, event.relatedPlayerId].some(
            (id) => id === playerId || id === assistPlayerId
          )
        )
      expect(hasChanged || new Set(teams).size === 2).toBe(true)
    }
    if (random.below(8) > 0) continue

    const { clock } = state
    const open = clock.pauses.find(({ resumedAt }) => resumedAt === null)
    const ownClock =
      open && random.below(2) === 0 ? withoutPause(clock, open) : clock
    const seen = {
      playedS: playedSeconds(ownClock, second(at)),
      seenPauses: ownClock.pauses.map(({ clientEventId }) => clientEventId),
    }
    const id = `event-${String(at)}`
    const present = state.stays.filter(({ leftAtS }) => leftAtS === null)
    const author = pick(random, present)
    const recorded = state.events.filter(
      ({ type, isVoided }) => !isVoided && PLAYED.includes(type)
    )
    const some = recorded.length > 0 ? pick(random, recorded) : undefined
    const kind = random.below(10)
    if (kind < 3) {
      const mate = present.find(
        ({ playerId, teamId }) =>
          teamId === author.teamId && playerId !== author.playerId
      )
      const command: Marked = {
        ...{ type: "goal", clientEventId: id, ...seen, isPenalty: false },
        ...{ playerId: author.playerId, assistPlayerId: mate?.playerId },
      }
      const arrivesAt = at + 1 + random.below(200)
      onTheWay.push({
        ...{ arrivesAt, command, teamId: author.teamId },
        after: state.events.length,
      })
    } else if (kind === 3) {
      const minuteS = random.below(playedSeconds(clock, second(at)) + 1)
      const teamId = teamShown(state, author.playerId, minuteS)
      const { playerId } = author
      const goal = { type: "goal", clientEventId: id, playerId } as const
      const late = { ...goal, minuteS, isPenalty: false }
      const change = addLateGoal(state, late, second(at))
      expect(change.accepted).toBe(teamId !== undefined)
      if (take(change, at, teamId)) counts.late += 1
    } else if (kind === 4 && some) {
      const playerId = pick(random, state.stays).playerId
      const teamId =
        playerId === some.playerId
          ? some.teamId
          : teamShown(state, playerId, shownMinute(state, some))
      const type = pick(random, ["goal", "own_goal"] as const)
      const change = correctEvent(state, {
        eventId: some.clientEventId,
        corrected: {
          ...{ type, clientEventId: id, playerId },
          ...{ isPenalty: false, assistPlayerId: null },
        },
      })
      expect(change.accepted).toBe(teamId !== undefined)
      if (take(change, at, teamId)) counts.corrected += 1
    } else if (kind === 5 && some) {
      const assistPlayerId = pick(random, state.stays).playerId
      const goalEventId = some.clientEventId
      const assist = { type: "assist", goalEventId, assistPlayerId } as const
      const before = state
      take(applyMatchCommand(state, assist, second(at)), at)
      if (state !== before) counts.assisted += 1
    } else {
      const command = randomCommand(random, state, id, seen)
      const teamId =
        "playerId" in command
          ? present.find((stay) => stay.playerId === command.playerId)?.teamId
          : undefined
      take(applyMatchCommand(state, command, second(at)), at, teamId)
    }
  }
  return counts
}

const shownMinute = (state: MatchState, { clientEventId }: MatchEvent) =>
  withinPlayedTime(state).events.find(
    (event) => event.clientEventId === clientEventId
  )?.minuteS ?? 0

interface Queued {
  readonly at: number
  readonly send: (state: MatchState, now: number) => MatchChange
}

/** One device alone, which marks everything at its time and keeps it in a queue. */
function markAlone(random: SeededRandom) {
  let state = stateWith()
  let paused = null as { readonly id: string; readonly at: number } | null
  const queue: Queued[] = []

  for (let at = 1; at <= 400; at += 1) {
    if (random.below(6) > 0) continue
    const playedS = playedSeconds(state.clock, second(at))
    const seenPauses = state.clock.pauses.map((pause) => pause.clientEventId)
    const id = `event-${String(at)}`
    const known = new Set(state.events.map((event) => event.clientEventId))
    const played = state.events.filter(
      ({ type, isVoided }) => !isVoided && PLAYED.includes(type)
    )
    const some = played.length > 0 ? pick(random, played) : undefined
    const command = (one: MatchCommand): Queued["send"] => {
      return (current, now) => applyMatchCommand(current, one, now)
    }
    let send = command(
      randomCommand(random, state, id, { playedS, seenPauses })
    )
    let next = paused
    const kind = random.below(12)
    if (kind < 3) {
      const since = paused ?? { id: `pause-${String(at)}`, at }
      const pause = { clientEventId: since.id, playedS }
      send = command(
        paused
          ? { type: "resume", ...pause, pausedForS: at - since.at }
          : { type: "pause", ...pause }
      )
      next = paused ? null : since
    } else if (kind < 5 && some) {
      const assistPlayerId = pick(random, state.stays).playerId
      const goalEventId = some.clientEventId
      send = command({ type: "assist", goalEventId, assistPlayerId })
    } else if (kind === 5 && some) {
      const { playerId } = pick(random, state.stays)
      const corrected = {
        type: "own_goal",
        clientEventId: id,
        playerId,
      } as const
      const eventId = some.clientEventId
      send = (current) => correctEvent(current, { eventId, corrected })
    }
    const change = send(state, second(at))
    if (!change.accepted) continue
    state = change.state
    paused = next
    queue.push({ at, send })
    const added = state.events.find((event) => !known.has(event.clientEventId))
    if (added && kind !== 5) {
      expect(withinPlayedTime({ ...state, events: [added] }).events).toEqual([
        { ...added, minuteS: playedS },
      ])
    }
  }
  return { state, queue }
}

/** The queue goes up in its order, all at once or in some parts. */
function sendLate(random: SeededRandom, queue: readonly Queued[]): MatchState {
  let now = 0
  return queue.reduce((state, { at, send }) => {
    now = Math.max(now, at)
    if (random.below(4) === 0) now += random.below(400)
    const change = send(state, second(now))
    if (!change.accepted) throw new Error(`at ${String(at)}: ${change.refusal}`)
    const pauses = change.state.clock.pauses.map((pause) =>
      pause.resumedAt === null || pause.resumeReceivedAt
        ? pause
        : { ...pause, resumeReceivedAt: second(now) }
    )
    return { ...change.state, clock: { ...change.state.clock, pauses } }
  }, stateWith())
}

describe("any match with pauses that arrive late", () => {
  it.each(SEED_BLOCKS)(
    "ends with the seconds it would have had if they had arrived on time (seeds $first to $last)",
    (block) => {
      for (let seed = block.first; seed <= block.last; seed += 1) {
        const { state, pauses, happened } = play(seededRandom(seed), 0)
        expect(state, `seed ${String(seed)}`).toEqual(
          playOnTime(pauses, happened)
        )
      }
    }
  )

  it.each(SEED_BLOCKS)(
    "keeps the score, the scorers, who is on the field and the ELO, also with changes while the pause is open (seeds $first to $last)",
    (block) => {
      for (let seed = block.first; seed <= block.last; seed += 1) {
        const { state, last } = play(seededRandom(seed), 90)
        const playedS = playedSeconds(state.clock, second(last))
        for (const { enteredAtS, leftAtS } of state.stays) {
          expect(enteredAtS).toBeLessThanOrEqual(leftAtS ?? playedS)
          expect(leftAtS ?? 0).toBeLessThanOrEqual(playedS)
        }
      }
    }
  )

  it.each(SEED_BLOCKS)(
    "records what one device marked in the seconds of then, however late it arrives (seeds $first to $last)",
    (block) => {
      for (let seed = block.first; seed <= block.last; seed += 1) {
        const random = seededRandom(seed)
        const { state, queue } = markAlone(random)
        const { stays, events } = sendLate(random, queue)

        expect({ stays, events }, `seed ${String(seed)}`).toEqual({
          ...{ stays: state.stays, events: state.events },
        })
      }
    }
  )

  describe("with everybody marking and an admin who corrects", () => {
    const total = { delayed: 0, refused: 0, corrected: 0, late: 0, assisted: 0 }
    let played = 0

    it.each(SEED_BLOCKS)(
      "counts every event for the team it was marked for, with its people on the field (seeds $first to $last)",
      ({ first, last }) => {
        for (let seed = first; seed <= last; seed += 1) {
          const counts = playWithEverybody(seededRandom(seed))
          for (const kind of Object.keys(total) as (keyof typeof total)[]) {
            total[kind] += counts[kind]
          }
          played += 1
        }
      }
    )

    it("refuses almost nothing, and had enough of each kind, in all the seeds together", () => {
      expect(played).toBe(RUNS)
      expect(total.refused).toBeLessThan(total.delayed / 20)
      expect(
        Math.min(total.corrected, total.late, total.assisted)
      ).toBeGreaterThan(RUNS / 3)
    })
  })

  it.each(SEED_BLOCKS)(
    "keeps them too when it ends paused, and when it is only shown (seeds $first to $last)",
    (block) => {
      for (let seed = block.first; seed <= block.last; seed += 1) {
        const random = seededRandom(seed)
        const { state, last } = play(random, random.below(90))
        const late = last + random.below(60)
        const playedS = playedSeconds(state.clock, second(last - 40))
        const pause = { type: "pause", clientEventId: "last", playedS } as const
        const paused = accept(state, pause, late)
        const ended = withClock(
          paused,
          endClock(paused.clock, second(late + 9))
        )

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
    }
  )
})
