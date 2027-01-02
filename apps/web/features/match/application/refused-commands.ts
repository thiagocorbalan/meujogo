import type { MatchCommand } from "@meujogo/engines"
import type { DeviceMoment } from "../../../lib/server-clock"
import type { CommandQueue, QueuedCommand, RejectedCommand, RejectionElsewhere } from "./command-queue"
import { CommandRefused } from "./match-gateway"
import { dependsOn, isForgettable } from "./queue-rules"

/** Everything that did not go in for the same reason. */
export type Rejection = {
  readonly error: CommandRefused
  readonly commands: readonly RejectedCommand[]
}

export type RefusedCommandsOptions = {
  queue: Pick<CommandQueue, "read" | "reject" | "dismissRejected">
  now: () => DeviceMoment
  /** Whether what is on the device is for this page to tell: another tab tells what was given there. */
  isOfPage: (key: number) => boolean
  /** Whether the person was told. Otherwise it is asked again later, also after the app was closed. */
  onRejected: (rejection: Rejection) => Promise<boolean>
  /** As soon as it is known that one never went in, whoever is to tell it. */
  onRefused?: ((one: RejectedCommand, error: CommandRefused) => void) | undefined
}

/** What never went in, until the person is told why. */
export function createRefusedCommands({ queue, now, isOfPage, onRejected, onRefused }: RefusedCommandsOptions) {
  const lost: MatchCommand[] = []
  /** Not written down on the device as rejected, or already told by another tab. */
  let unwritten: readonly RejectedCommand[] = []
  const reasons = new Map<number, CommandRefused>()
  const telling = new Set<number>()
  /** Here, even if the device could not take them out yet. */
  const told = new Set<number>()

  /** Whether the device could write it down. */
  async function add(one: QueuedCommand, error: CommandRefused, dependents: readonly number[]): Promise<boolean> {
    lost.push(one.command)
    refuse(one, error)
    try {
      await queue.reject(one.key, error.code, dependents)
      return true
    } catch {
      unwritten = [...unwritten, { ...one, code: error.code }]
      return false
    }
  }

  /** The tab that sent it may have told it already, but not to who gave it here. Gives whether that is left to do. */
  function learn(one: QueuedCommand, { code }: RejectionElsewhere, isGivenHere: boolean): boolean {
    if (reasons.has(one.key)) return false
    lost.push(one.command)
    note(one, code, isGivenHere)
    return isGivenHere
  }

  /** Left the device, and the server does not have it. A pause may be there under another id, so its end still goes. */
  function miss(one: QueuedCommand, code: string, isToTell: boolean): void {
    if (one.command.type !== "pause") lost.push(one.command)
    note(one, code, isToTell)
  }

  function note(one: QueuedCommand, code: string, isToTell: boolean): void {
    refuse(one, new CommandRefused(code))
    if (isToTell) unwritten = [...unwritten, { ...one, code }]
  }

  function refuse(one: QueuedCommand, error: CommandRefused): void {
    reasons.set(one.key, error)
    onRefused?.({ ...one, code: error.code }, error)
  }

  /** Why it did not go in, when that is known. */
  function reasonOf({ key, command }: QueuedCommand): CommandRefused | null {
    return reasons.get(key) ?? (isLost(command) ? new CommandRefused("not_found") : null)
  }

  /** Whether it made sense only with one that never went in. */
  function isLost(command: MatchCommand): boolean {
    return lost.some((other) => dependsOn(command, other))
  }

  async function tell(): Promise<void> {
    const { rejected } = await queue.read()
    const { wallMs } = now()
    const done = rejected.filter((one) => told.has(one.key) || (isForgettable(one, wallMs) && !isOfPage(one.key))).map(({ key }) => key)
    if (done.length > 0) await queue.dismissRejected(done).catch(() => {})
    const known = new Map([...unwritten, ...rejected.filter(({ key }) => isOfPage(key))].map((one) => [one.key, one]))
    const untold = [...known.values()].filter(({ key }) => !done.includes(key) && !telling.has(key))
    for (const code of new Set(untold.map((one) => one.code))) {
      const commands = untold.filter((one) => one.code === code)
      const error = commands.map(({ key }) => reasons.get(key)).find((known) => known !== undefined) ?? new CommandRefused(code)
      void tellOne({ error, commands }).catch(() => {})
    }
  }

  async function tellOne(rejection: Rejection): Promise<void> {
    const keys = rejection.commands.map(({ key }) => key)
    keys.forEach((key) => telling.add(key))
    try {
      if (!(await onRejected(rejection))) return
      keys.forEach((key) => told.add(key))
      unwritten = unwritten.filter(({ key }) => !keys.includes(key))
      await queue.dismissRejected(keys)
    } finally {
      keys.forEach((key) => telling.delete(key))
    }
  }

  return {
    add,
    tell,
    /** Whether the person has to be told of something that is not on the device. */
    hasUnwritten: () => unwritten.length > 0,
    learn,
    miss,
    reasonOf,
    isLost,
    /** Never got to the queue, and takes along what was given about it. */
    lose: (command: MatchCommand) => void lost.push(command),
  }
}
