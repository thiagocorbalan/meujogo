import type { GroupOwnership } from "../../../../kernel/group-ownership.js"

export const ACCOUNT_PLAN_REPOSITORY = Symbol("AccountPlanRepository")

export interface AccountPlanRepository {
  readOwnership(userId: string): Promise<GroupOwnership>
  isOnWaitlist(userId: string): Promise<boolean>
  /** Joining again changes nothing. */
  joinWaitlist(userId: string): Promise<void>
}
