import type { GatewayCommand, InSession, MatchGateway, ReceivedMatch, SendResult } from "../match-gateway"

type Answer = SendResult | Error

/** A server that answers only when the test says so. */
export class FakeGateway implements MatchGateway<InSession> {
  readonly capabilities: InSession = { corrections: true, session: true, outlivesScreen: true }
  readonly sent: GatewayCommand[] = []
  loaded: ReceivedMatch | null | Error
  private readonly waiting: ((answer: Answer) => void)[] = []

  constructor(loaded: ReceivedMatch | null | Error) {
    this.loaded = loaded
  }

  async load(): Promise<ReceivedMatch | null> {
    if (this.loaded instanceof Error) throw this.loaded
    return this.loaded
  }

  async send(command: GatewayCommand): Promise<SendResult> {
    this.sent.push(command)
    const answer = await new Promise<Answer>((resolve) => this.waiting.push(resolve))
    if (answer instanceof Error) throw answer
    return answer
  }

  /** To the oldest command without an answer. */
  accept(match: ReceivedMatch): void {
    this.answer({ status: "accepted", match })
  }

  answer(answer: Answer): void {
    const resolve = this.waiting.shift()
    if (!resolve) throw new Error("nothing was sent")
    resolve(answer)
  }
}
