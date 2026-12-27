import type { AccountPlanRepository } from "./ports/account-plan-repository.js"

export class JoinProWaitlist {
  constructor(
    private readonly plans: Pick<AccountPlanRepository, "joinWaitlist">
  ) {}

  execute(userId: string): Promise<void> {
    return this.plans.joinWaitlist(userId)
  }
}
