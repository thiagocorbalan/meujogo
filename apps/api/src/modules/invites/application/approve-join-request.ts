import type { OpenGames } from "../../../kernel/open-games.js"
import { requireAdmin } from "../../../kernel/require-admin.js"
import { newcomerPlayer } from "../domain/claimable-player.js"
import { PlayerAlreadyClaimedError } from "../domain/invite-errors.js"
import { requirePending, type PendingRequest } from "../domain/join-request.js"
import type { JoinAnswerNotice } from "./ports/join-answer-notice.js"
import type {
  AnswerInProgress,
  AnswerRef,
  JoinRequestRepository,
} from "./ports/join-request-repository.js"

export class ApproveJoinRequest {
  constructor(
    private readonly requests: Pick<JoinRequestRepository, "answer">,
    private readonly notice: Pick<JoinAnswerNotice, "approved">,
    private readonly openGames: Pick<OpenGames, "playersChanged">
  ) {}

  async execute(ref: AnswerRef): Promise<void> {
    const { person, isNewPlayer } = await this.requests.answer(
      ref,
      async (answer) => {
        requireAdmin(answer.actorRole)
        const request = requirePending(answer.request)
        const { id, userId } = request
        const playerId = await givePlayer(answer, request)
        await answer.close(id, "active")
        await answer.record({
          action: "join_approved",
          targetId: id,
          data: { userId, playerId },
        })
        return {
          person: await answer.findPerson(userId),
          isNewPlayer: request.choice.kind === "new",
        }
      }
    )
    if (isNewPlayer) this.openGames.playersChanged(ref.groupId)
    this.notice.approved(person)
  }
}

async function givePlayer(
  answer: AnswerInProgress,
  { userId, choice }: PendingRequest
): Promise<string> {
  if (choice.kind === "new") {
    const initialElo = await answer.findInitialElo()
    return answer.createPlayer(userId, newcomerPlayer(choice, initialElo))
  }
  if (!(await answer.linkPlayer(choice.playerId, userId))) {
    throw new PlayerAlreadyClaimedError()
  }
  return choice.playerId
}
