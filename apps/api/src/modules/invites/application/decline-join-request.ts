import { requireAdmin } from "../../../kernel/require-admin.js"
import { requirePending } from "../domain/join-request.js"
import type { JoinAnswerNotice } from "./ports/join-answer-notice.js"
import type {
  AnswerRef,
  JoinRequestRepository,
} from "./ports/join-request-repository.js"

export class DeclineJoinRequest {
  constructor(
    private readonly requests: Pick<JoinRequestRepository, "answer">,
    private readonly notice: Pick<JoinAnswerNotice, "declined">
  ) {}

  async execute(ref: AnswerRef): Promise<void> {
    const person = await this.requests.answer(ref, async (answer) => {
      requireAdmin(answer.actorRole)
      const { id, userId, choice } = requirePending(answer.request)
      await answer.close(id, "declined")
      await answer.record({
        action: "join_declined",
        targetId: id,
        data: {
          userId,
          playerId: choice.kind === "existing" ? choice.playerId : null,
        },
      })
      return answer.findPerson(userId)
    })
    this.notice.declined(person)
  }
}
