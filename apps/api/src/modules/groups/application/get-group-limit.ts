import type { GroupLimit } from "@meujogo/shared"
import { canOwnAnotherGroup } from "../../../kernel/group-ownership.js"
import type { AccountPlanRepository } from "./ports/account-plan-repository.js"

export class GetGroupLimit {
  constructor(
    private readonly plans: Pick<
      AccountPlanRepository,
      "readOwnership" | "isOnWaitlist"
    >
  ) {}

  async execute(userId: string): Promise<GroupLimit> {
    return {
      canCreate: canOwnAnotherGroup(await this.plans.readOwnership(userId)),
      onWaitlist: await this.plans.isOnWaitlist(userId),
    }
  }
}
