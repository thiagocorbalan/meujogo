import type { JoinRequest } from "../domain/join-request.js"
import type { JoinRequestRepository } from "./ports/join-request-repository.js"
import { visibleAccountName } from "./visible-account-name.js"

export class ListGroupJoinRequests {
  constructor(
    private readonly requests: Pick<JoinRequestRepository, "listPending">
  ) {}

  async execute(groupId: string): Promise<JoinRequest[]> {
    const pending = await this.requests.listPending(groupId)
    return pending.map((request) => ({
      ...request,
      accountName: visibleAccountName(request.accountName),
    }))
  }
}
