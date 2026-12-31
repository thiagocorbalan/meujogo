import type { CommandQueue, GivenCommand, QueuedCommand, RejectedCommand, RejectionElsewhere } from "../command-queue"

type Change = "append" | "settle" | "reject" | "dismissRejected"

/** What a device keeps, which outlives the page: another `createMatchCommands` with it is the match opened again. */
export class FakeQueue implements CommandQueue {
  pending: readonly QueuedCommand[] = []
  rejected: readonly RejectedCommand[] = []
  /** The changes that the device cannot write now. */
  readonly failing = new Set<Change>()
  isClosed = false
  private count = 0
  private readonly listeners = new Set<(rejection: RejectionElsewhere | null) => void>()
  private lastSender: Promise<unknown> = Promise.resolve()

  async append(given: GivenCommand): Promise<QueuedCommand> {
    this.write("append")
    const queued = { ...given, key: (this.count += 1) }
    this.pending = [...this.pending, queued]
    return queued
  }

  async read() {
    return { pending: this.pending, rejected: this.rejected }
  }

  async settle(keys: readonly number[]): Promise<void> {
    this.write("settle")
    this.pending = this.pending.filter(({ key }) => !keys.includes(key))
  }

  async reject(key: number, code: string, dependents: readonly number[]): Promise<void> {
    this.write("reject")
    const one = this.pending.find((queued) => queued.key === key)
    this.pending = this.pending.filter((queued) => queued !== one && !dependents.includes(queued.key))
    if (one) this.rejected = [...this.rejected, { ...one, code }]
    this.listeners.forEach((listener) => listener({ key, code }))
  }

  async dismissRejected(keys: readonly number[]): Promise<void> {
    this.write("dismissRejected")
    this.rejected = this.rejected.filter(({ key }) => !keys.includes(key))
  }

  runAsOnlySender<Result>(send: () => Promise<Result>): Promise<Result> {
    const turn = this.lastSender.then(send)
    this.lastSender = turn.catch(() => {})
    return turn
  }

  subscribe(onChange: (rejection: RejectionElsewhere | null) => void): () => void {
    this.listeners.add(onChange)
    return () => void this.listeners.delete(onChange)
  }

  close(): void {
    this.isClosed = true
  }

  /** What another tab did gets known here. */
  tellOtherTabs(): void {
    this.listeners.forEach((listener) => listener(null))
  }

  private write(change: Change): void {
    if (this.failing.has(change)) throw new Error(`the device could not ${change}`)
  }
}
