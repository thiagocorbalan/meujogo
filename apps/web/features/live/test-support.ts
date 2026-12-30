import type { LiveUpdate } from "@meujogo/shared"

/** Stands in for the one of the browser, which jsdom does not have. */
export class FakeEventSource extends EventTarget {
  static opened: FakeEventSource[] = []

  static get last(): FakeEventSource {
    return FakeEventSource.opened.at(-1)!
  }

  static get open(): FakeEventSource[] {
    return FakeEventSource.opened.filter(({ isClosed }) => !isClosed)
  }

  readonly url: string
  readonly options: EventSourceInit
  isClosed = false

  constructor(url: string, options: EventSourceInit = {}) {
    super()
    this.url = url
    this.options = options
    FakeEventSource.opened.push(this)
  }

  close(): void {
    this.isClosed = true
  }

  /** As the browser does, delivers nothing once closed. */
  send(type: string, data = "{}"): void {
    if (!this.isClosed) this.dispatchEvent(new MessageEvent(type, { data }))
  }

  update(update: LiveUpdate): void {
    this.send("update", JSON.stringify(update))
  }

  fail(): void {
    if (!this.isClosed) this.dispatchEvent(new Event("error"))
  }
}

/** Time that passes only when the test says so. */
export class FakeClock {
  private ms = 0
  private lastTimer = 0
  private readonly timers = new Map<number, { atMs: number; work: () => void }>()

  readonly now = () => this.ms

  readonly setTimer = (work: () => void, waitMs: number) => {
    this.lastTimer += 1
    this.timers.set(this.lastTimer, { atMs: this.ms + waitMs, work })
    return this.lastTimer
  }

  readonly clearTimer = (timer: number) => void this.timers.delete(timer)

  get pendingTimers(): number {
    return this.timers.size
  }

  /** The phone sleeps: the hour goes on, and no timer runs. */
  sleep(ms: number): void {
    this.ms += ms
  }

  async pass(ms: number): Promise<void> {
    const endMs = this.ms + ms
    for (let next = this.nextUntil(endMs); next; next = this.nextUntil(endMs)) {
      const [timer, { atMs, work }] = next
      this.timers.delete(timer)
      this.ms = Math.max(this.ms, atMs)
      work()
      await settle()
    }
    this.ms = endMs
  }

  private nextUntil(endMs: number) {
    return [...this.timers].filter(([, { atMs }]) => atMs <= endMs).sort(([, a], [, b]) => a.atMs - b.atMs)[0]
  }
}

/** Lets the promises that are already answered go on. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await Promise.resolve()
}
