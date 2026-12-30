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
