import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import type { DescribeSession, SessionDescription } from "./describe-session.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionRef } from "./session-ref.js"

export class GetSession {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: SessionFinder,
    private readonly describeSession: DescribeSession,
    private readonly now: () => Date
  ) {}

  execute(ref: SessionRef): Promise<SessionDescription> {
    const serverNow = this.now()
    return this.snapshot.inSnapshot(async () => {
      const session = await this.sessions.find(ref)
      if (!session) throw new NotFoundError()
      return this.describeSession.execute(ref.groupId, session, serverNow)
    })
  }
}
