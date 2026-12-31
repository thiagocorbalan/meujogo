import type { MatchCommand } from "@meujogo/engines"
import type { DeviceMoment } from "../../../lib/server-clock"
import type { CommandQueue, QueuedCommand, RejectedCommand } from "./command-queue"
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
  /** Whether the person was told. Otherwise it is asked again later, also after the app was closed. */
  onRejected: (rejection: Rejection) => Promise<boolean>
}

/** What never went in, until the person is told why. */
export function createRefusedCommands({ queue, now, onRejected }: RefusedCommandsOptions) {
  const lost: MatchCommand[] = []
  /** The device could not write down that they were rejected. */
  let unwritten: readonly RejectedCommand[] = []
  const reasons = new Map<number, CommandRefused>()
  const telling = new Set<number>()

  /** Whether the device could write it down. */
  async function add(one: QueuedCommand, error: CommandRefused, dependents: readonly number[]): Promise<boolean> {
    lost.push(one.command)
    reasons.set(one.key, error)
    try {
      await queue.reject(one.key, error.code, dependents)
      return true
    } catch {
      unwritten = [...unwritten, { ...one, code: error.code }]
      return false
    }
  }

  async function tell(): Promise<void> {
    const { rejected } = await queue.read()
    const { wallMs } = now()
    const old = rejected.filter((one) => isForgettable(one, wallMs)).map(({ key }) => key)
    if (old.length > 0) await queue.dismissRejected(old)
    const untold = [...rejected, ...unwritten].filter(({ key }) => !old.includes(key) && !telling.has(key))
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
      unwritten = unwritten.filter(({ key }) => !keys.includes(key))
      await queue.dismissRejected(keys)
    } finally {
      keys.forEach((key) => telling.delete(key))
    }
  }

  return {
    add,
    tell,
    /** Never got to the queue, and takes along what was given about it. */
    lose: (command: MatchCommand) => void lost.push(command),
    /** Whether it made sense only with one that never went in. */
    isLost: (command: MatchCommand) => lost.some((other) => dependsOn(command, other)),
  }
}
