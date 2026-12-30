export const GOAL_HISTORY = Symbol("GoalHistory")

export interface GoalTally {
  readonly playerId: string
  /** Own goals do not count. */
  readonly goals: number
  readonly matches: number
}

export interface GoalHistory {
  /** Who has not played may be missing. */
  listTallies(groupId: string): Promise<readonly GoalTally[]>
}
