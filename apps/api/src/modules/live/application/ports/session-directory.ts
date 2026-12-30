export const SESSION_DIRECTORY = Symbol("SessionDirectory")

export interface SessionDirectory {
  /** Whether the session exists in that group. */
  has(ref: {
    readonly groupId: string
    readonly sessionId: string
  }): Promise<boolean>
}
