import { buildMatchView, type ServerState } from "../build-match-view"
import type { MatchIntent } from "../command-of"
import type { GivenCommand } from "../command-queue"
import { createMatchCommands, REPEATED_TAP_MS, type FailedCommand } from "../create-match-commands"
import type { GatewayCommand, ReceivedMatch } from "../match-gateway"
import { newestMatch } from "../newest-match"
import type { Rejection } from "../refused-commands"
import type { SendingStop } from "../sending-stops"
import { exampleMatch, idOf, instant } from "./example"
import { FakeGateway } from "./fake-gateway"
import { FakeQueue } from "./fake-queue"

/** The same moment by the two clocks of a device that never slept. */
export const momentOf = (ms: number) => ({ ms, wallMs: ms })

type Told = { failures: FailedCommand[]; notKept: GivenCommand[]; rejections: Rejection[]; stops: SendingStop[]; emptied: { hasSent: boolean }[] }

/** A page with the match open, 60 s after it started. What it tells the person is in `told`. */
export class Device {
  ms = 60_000
  /** How long the clock that can stop was stopped. */
  sleptMs = 0
  server: ServerState
  isSignedIn = true
  /** Whether there is a screen to tell what was rejected. */
  canTell = true
  /** What the match has by the time that it is read again. */
  latest: ReceivedMatch | null = null
  readonly told: Told = { failures: [], notKept: [], rejections: [], stops: [], emptied: [] }
  readonly gateway: FakeGateway
  readonly queue: FakeQueue
  readonly commands: ReturnType<typeof createMatchCommands>

  constructor({ queue = new FakeQueue(), server = {}, firstId = 101 }: { queue?: FakeQueue; server?: Partial<ServerState>; firstId?: number } = {}) {
    let created = 0
    const { told } = this
    this.queue = queue
    this.server = { match: exampleMatch(), assistsEnabled: true, ...server }
    this.gateway = new FakeGateway(this.server.match)
    this.commands = createMatchCommands({
      gateway: this.gateway,
      queue,
      now: () => ({ ms: this.ms, wallMs: this.ms + this.sleptMs }),
      newId: () => idOf(firstId + (created += 1) - 1),
      readServer: () => this.server,
      storeMatch: async (match) => this.read(match),
      reread: async () => {
        if (this.latest) this.read(this.latest)
        return this.latest
      },
      canSend: () => this.isSignedIn,
      onFailure: (failure) => void told.failures.push(failure),
      onNotKept: (given) => void told.notKept.push(given),
      onRejected: async (rejection) => {
        if (this.canTell) told.rejections.push(rejection)
        return this.canTell
      },
      onStopped: (stop) => void told.stops.push(stop),
      onEmptied: (outcome) => void told.emptied.push(outcome),
    })
  }

  read(match: ReceivedMatch): void {
    this.server = { ...this.server, match: newestMatch(this.server.match, match) }
  }

  get shown(): ReceivedMatch {
    return buildMatchView(this.server, this.commands.getPending())
  }

  submit(intent: MatchIntent) {
    const submission = this.commands.submit(intent)
    if (submission.status !== "sent") throw new Error(`it was ${submission.status}`)
    return submission
  }

  /** Long enough for no tap to be the second of a double one. */
  submitLater(intent: MatchIntent) {
    this.ms += REPEATED_TAP_MS + 1
    return this.submit(intent)
  }

  /** What the server has once it took the command, `elapsed` seconds after the start. */
  matchWith(command: GatewayCommand, elapsed: number, base = this.server.match): ReceivedMatch {
    const match =
      command.type === "finish"
        ? { ...base, status: "finished" as const, endedAt: instant(elapsed) }
        : buildMatchView({ ...this.server, match: base }, [{ command, givenAtMs: Date.parse(instant(elapsed)) }])
    return { ...match, serverNow: instant(elapsed), receivedAtMs: this.ms, receivedAtWallMs: this.ms + this.sleptMs }
  }
}

/** Everything that does not wait for the server, or for the time, is done. */
export async function arrive(): Promise<void> {
  for (let step = 0; step < 100; step += 1) await Promise.resolve()
}
