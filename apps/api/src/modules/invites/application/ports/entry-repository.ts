import type { NewcomerPlayer } from "../../domain/claimable-player.js"
import type { InviteAuditEntry } from "../../domain/invite-audit.js"
import type { FoundInvite } from "../../domain/invite.js"
import type { RequestedChoice } from "../../domain/join-choice.js"
import type { Participation } from "../../domain/participation.js"

export const ENTRY_REPOSITORY = Symbol("EntryRepository")

export interface EntryRef {
  readonly token: string
  readonly userId: string
}

export interface EntrySettings {
  readonly requiresApproval: boolean
  readonly initialElo: number
}

/** One account joining one group, while neither it nor the link can change. */
export interface EntryInProgress {
  /** Exactly as the account has it. */
  readonly accountName: string
  /** `null` when the link was replaced meanwhile. */
  readonly invite: FoundInvite | null
  readonly participation: Participation | null
  /** They stay as read until the end. Ask before `holdPlayer`. */
  findSettings(): Promise<EntrySettings>
  /**
   * `null` when the group has not written its rules; a version stays as read until the end.
   * Ask before `holdPlayer`.
   */
  findRulesVersion(): Promise<number | null>
  /** Keeps everyone else from the player; `false` when it is not free in the group. */
  holdPlayer(playerId: string): Promise<boolean>
  /** Changes nothing else in the player. */
  linkPlayer(playerId: string): Promise<void>
  /** Already linked to the account. */
  createPlayer(player: NewcomerPlayer): Promise<string>
  /** In the place of a declined request, if any. */
  addMember(): Promise<string>
  /** In the place of a declined request, if any. */
  addRequest(choice: RequestedChoice): Promise<string>
  acceptRules(memberId: string, version: number): Promise<void>
  /** Signed by the account. */
  record(entry: InviteAuditEntry): Promise<void>
}

export interface EntryRepository {
  /**
   * `null` stands for a link that does not exist. Saved whole or not at all.
   * Throws `InviteBusyError` when the turn takes too long to come.
   */
  enter<Result>(
    ref: EntryRef,
    work: (entry: EntryInProgress | null) => Promise<Result>
  ): Promise<Result>
}
