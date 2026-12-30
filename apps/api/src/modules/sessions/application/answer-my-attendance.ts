import type { MyAnswer } from "@meujogo/shared"
import { ForbiddenError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import { actorOf } from "./attendance-actor.js"
import { REQUEST_OF_ANSWER } from "./attendance-request.js"
import type { ChangeAttendance } from "./change-attendance.js"
import type { PlayerRegistry } from "./ports/player-registry.js"
import type { SessionRef } from "./session-ref.js"

export class AnswerMyAttendance {
  constructor(
    private readonly attendance: ChangeAttendance,
    private readonly registry: Pick<PlayerRegistry, "lockByAccount">
  ) {}

  /** The account is the only thing that says whose answer it is. */
  execute({
    groupId,
    sessionId,
    userId,
    role,
    answer,
  }: SessionRef & {
    readonly userId: string
    readonly role: GroupRole
    readonly answer: MyAnswer
  }): Promise<void> {
    return this.attendance.execute(
      {
        groupId,
        sessionId,
        actor: actorOf(role),
        request: REQUEST_OF_ANSWER[answer],
        changedBy: userId,
      },
      async () => {
        const playerId = await this.registry.lockByAccount({ groupId, userId })
        if (!playerId) throw new ForbiddenError()
        return playerId
      }
    )
  }
}
