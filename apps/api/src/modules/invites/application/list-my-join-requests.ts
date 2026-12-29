import { isAvailable } from "../domain/invited-group.js"
import type { MyJoinRequest } from "../domain/join-request.js"
import type { JoinRequestRepository } from "./ports/join-request-repository.js"

export class ListMyJoinRequests {
  constructor(
    private readonly requests: Pick<JoinRequestRepository, "listOf">
  ) {}

  async execute(userId: string): Promise<MyJoinRequest[]> {
    const requests = await this.requests.listOf(userId)
    return requests.filter(({ group }) => isAvailable(group))
  }
}
