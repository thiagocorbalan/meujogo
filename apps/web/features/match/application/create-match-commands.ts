import { DOUBLE_TAP_MS } from "../../../lib/double-tap"
import { isInDoubt, serverTimeAt } from "../../../lib/server-clock"
import { changeOf, recordedMatch, type ServerState } from "./build-match-view"
import { commandOf, isEventIntent, isOfLineup, type CommandIntent, type MatchIntent } from "./command-of"
import type { GivenCommand } from "./command-queue"
import { COMMANDS_PENDING, createCommandSender, type CommandSenderOptions } from "./command-sender"
import type { Correction } from "./doubtful-commands"
import { AnswerLost, CommandRefused, type GatewayCommand, type MatchCapabilities, type MatchGateway, type ReceivedMatch } from "./match-gateway"
import type { Outbox, QueueStatus, Settlement } from "./queue-view"
import { stateOf } from "./match-state"

/** How long a second tap for the same player is taken as the same one. */
export const REPEATED_TAP_MS = 1800

/** What did not even get to the queue. */
export type FailedCommand = {
  readonly command: GatewayCommand
  readonly error: unknown
  readonly mayBeWritten: boolean
  /** Whether whoever asked is still there to tell what came out of it. */
  readonly isAwaited: () => boolean
}

export type MatchCommandsOptions<Capabilities extends MatchCapabilities = MatchCapabilities> = CommandSenderOptions & {
  gateway: MatchGateway<Capabilities>
  newId: () => string
  /** `null` while there is no match to change. */
  readServer: () => ServerState | null
  /** What is on the screen may be old by then, or there may be no screen at all. */
  onFailure: (failure: FailedCommand) => void
}

export type Submission =
  | { readonly status: "sent"; readonly command: GatewayCommand; readonly settled: Promise<Settlement> }
  /** Repeated, already so in the match, or before there is enough to know what it means. */
  | { readonly status: "ignored" }
  | { readonly status: "refused"; readonly error: CommandRefused }

/** Who tells by itself what came out of the command, while it is there. */
type Asker = Pick<FailedCommand, "isAwaited">

export type MatchCommands<Capabilities extends MatchCapabilities = MatchCapabilities> = {
  /** Of the gateway that takes them. */
  capabilities: Capabilities
  /** The only way in for whatever changes the match. */
  submit: (intent: MatchIntent, asker?: Asker) => Submission
  /** Tries now to send what was given before, also before the app was closed. Over once it was tried, whatever came out of it. */
  sendPending: () => Promise<void>
  /** Given and without an answer yet, in order. */
  getPending: () => readonly GivenCommand[]
  getOutbox: () => Outbox
  /** Until it is `ready`, nothing is taken, and `sendPending` reads again what failed to be read. */
  getQueueStatus: () => QueueStatus
  subscribe: (onChange: () => void) => () => void
  /** Forgets it all in this page, when the account is no longer in it. */
  close: () => void
}

const NOBODY: Asker = { isAwaited: () => false }
const IGNORED: Submission = { status: "ignored" }

/** Shows each command at once, and lets through only what holds in the match of the screen. */
export function createMatchCommands<Capabilities extends MatchCapabilities>(
  options: MatchCommandsOptions<Capabilities>
): MatchCommands<Capabilities> {
  const { gateway, now, newId, readServer, onFailure } = options
  const sender = createCommandSender(options)
  const taps = createTapFilter()

  function submit(intent: MatchIntent, asker = NOBODY): Submission {
    const server = readServer()
    if (!server || sender.getStatus() !== "ready") return IGNORED
    return intent.type === "finish" ? finish(asker) : give(intent, server, asker)
  }

  function finish(asker: Asker): Submission {
    const command = { type: "finish" } as const
    if (sender.hasUnsent()) {
      // Whatever holds them is told again, and it may be that the person has to sign in.
      void sender.send()
      return refuse(command, COMMANDS_PENDING, asker)
    }
    const settled = sender.finish().then((settlement) => {
      if (!settlement.isDone) {
        const { error } = settlement
        onFailure({ command, error, mayBeWritten: error instanceof AnswerLost, ...asker })
      }
      return settlement
    })
    return { status: "sent", command, settled }
  }

  function refuse(command: GatewayCommand, code: string, asker: Asker): Submission {
    const error = new CommandRefused(code)
    onFailure({ command, error, mayBeWritten: false, ...asker })
    return { status: "refused", error }
  }

  function give(intent: CommandIntent, server: ServerState, asker: Asker): Submission {
    const moment = now()
    if (!isKnown(intent, server) || taps.isRepeated(intent, moment.ms)) return IGNORED

    const clientEventId = newId()
    const isTimeInDoubt = isInDoubt(server.match, moment)
    const pending = sender.getSettled(isTimeInDoubt ? null : server.match)
    /** The same command, as it is by what `answer` says of the time. */
    const commandBy = (answer: ReceivedMatch, before: readonly GivenCommand[]) => {
      const recorded = recordedMatch(server, before)
      const givenAtMs = serverTimeAt(answer, moment)
      const command = commandOf(intent, { match: recorded, atMs: givenAtMs, clientEventId, squad: server.squad })
      return { recorded, given: command && { command, givenAtMs, givenAtWallMs: moment.wallMs, gameStartsAt: server.gameStartsAt } }
    }
    const { recorded, given } = commandBy(server.match, pending)
    if (!given) return IGNORED
    const { command } = given
    const state = stateOf(recorded, server.assistsEnabled, server.squad?.fieldPlayersPerTeam)
    const change = changeOf(state, given, recorded)
    if (!change.accepted) return refuse(command, change.refusal, asker)
    if (change.state === state) return IGNORED

    taps.remember(intent, moment.ms)
    if (intent.type === "undo") {
      // The same player can be tapped right away for the event that should have been.
      const undone = recorded.events.find(({ id }) => id === intent.targetId)
      if (undone && !isOfLineup(undone)) taps.forget(undone)
    }
    const correct: Correction = (match, settled) => commandBy(match, pending.map(settled)).given ?? given
    return { status: "sent", command, settled: sender.add(given, isTimeInDoubt && "playedS" in command ? correct : undefined) }
  }

  return {
    capabilities: gateway.capabilities,
    submit,
    sendPending: sender.send,
    getPending: sender.getPending,
    getOutbox: sender.getOutbox,
    getQueueStatus: sender.getStatus,
    close: sender.close,
    subscribe: sender.subscribe,
  }
}

/** Without the rules of the session, nobody knows whether the goal has to ask for its assist. */
function isKnown(intent: MatchIntent, { assistsEnabled, squad }: ServerState): boolean {
  if (isOfLineup(intent)) return squad !== undefined
  return assistsEnabled !== undefined || !(isEventIntent(intent) || intent.type === "assist")
}

function isOfClock({ type }: MatchIntent): boolean {
  return type === "pause" || type === "resume"
}

function createTapFilter() {
  const lastTaps = new Map<string, number>()
  return {
    isRepeated(intent: MatchIntent, momentMs: number): boolean {
      const lastMs = lastTaps.get(tapOf(intent))
      return lastMs !== undefined && momentMs - lastMs <= (isOfClock(intent) ? DOUBLE_TAP_MS : REPEATED_TAP_MS)
    },
    remember(intent: MatchIntent, momentMs: number): void {
      if (isEventIntent(intent) || isOfLineup(intent) || isOfClock(intent)) lastTaps.set(tapOf(intent), momentMs)
    },
    forget: (intent: MatchIntent) => void lastTaps.delete(tapOf(intent)),
  }
}

/** A penalty is one, whatever came out of it, and so is the button of the clock, which pauses and resumes. */
function tapOf(intent: MatchIntent): string {
  if (isOfLineup(intent)) return JSON.stringify(intent)
  if (!isEventIntent(intent)) return isOfClock(intent) ? "clock" : intent.type
  const isPenalty = intent.type === "missed_penalty" || (intent.type === "goal" && intent.isPenalty)
  return `${isPenalty ? "penalty" : intent.type} ${intent.playerId}`
}
