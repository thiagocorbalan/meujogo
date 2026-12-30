import { AccountNameRequiredError } from "../../../kernel/account-name-required.error.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import { newcomerPlayer } from "../domain/claimable-player.js"
import {
  InviteExpiredError,
  PlayerAlreadyClaimedError,
  RulesChangedError,
} from "../domain/invite-errors.js"
import { requireOpen } from "../domain/invite.js"
import {
  toRequestedChoice,
  type JoinChoice,
  type RequestedChoice,
} from "../domain/join-choice.js"
import { situationOf } from "../domain/participation.js"
import { requireWellFormed } from "./invite-token.js"
import type {
  EntryInProgress,
  EntryRepository,
} from "./ports/entry-repository.js"
import { visibleAccountName } from "./visible-account-name.js"

export interface JoinGroupInput {
  readonly token: string
  readonly userId: string
  readonly choice: JoinChoice
  readonly acceptedRulesVersion?: number | undefined
}

export type JoinGroupResult =
  | { readonly status: "active"; readonly slug: string }
  | { readonly status: "pending"; readonly groupId: string }

interface Entry {
  readonly status: JoinGroupResult["status"]
  /** Whether the open games show something new, to anyone who may be on them. */
  readonly changesGames: boolean
}

export class JoinGroup {
  constructor(
    private readonly entries: EntryRepository,
    private readonly openGames: Pick<OpenGames, "playersChanged">,
    private readonly now: () => Date
  ) {}

  async execute(input: JoinGroupInput): Promise<JoinGroupResult> {
    requireWellFormed(input.token)
    const { group, status, changesGames } = await this.entries.enter(
      input,
      async (entry) => {
        if (!entry) throw new InviteExpiredError()
        const group = requireOpen(entry.invite, this.now())
        return { group, ...(await this.join(entry, input)) }
      }
    )
    if (changesGames) this.openGames.playersChanged(group.id)
    return status === "active"
      ? { status, slug: group.slug }
      : { status, groupId: group.id }
  }

  private async join(
    entry: EntryInProgress,
    input: JoinGroupInput
  ): Promise<Entry> {
    const situation = situationOf(entry.participation)
    switch (situation.kind) {
      case "member":
        return { status: "active", changesGames: false }
      case "pending":
        return { status: "pending", changesGames: false }
      case "member_without_player": {
        const choice = namedChoice(entry, input.choice)
        const { initialElo } = await entry.findSettings()
        const playerId = await takePlayer(entry, choice, initialElo)
        await entry.record({
          action: "player_claimed",
          targetId: situation.memberId,
          data: { userId: input.userId, playerId },
        })
        // Whoever is already a member may be on a game, which now takes their answer.
        return { status: "active", changesGames: true }
      }
      case "visitor": {
        const status = await joinAsVisitor(entry, input)
        const isNewPlayer = status === "active" && input.choice.kind === "new"
        return { status, changesGames: isNewPlayer }
      }
    }
  }
}

async function joinAsVisitor(
  entry: EntryInProgress,
  { userId, choice: chosen, acceptedRulesVersion }: JoinGroupInput
): Promise<JoinGroupResult["status"]> {
  const choice = namedChoice(entry, chosen)
  const rulesVersion = await entry.findRulesVersion()
  if (rulesVersion !== null && rulesVersion !== acceptedRulesVersion) {
    throw new RulesChangedError()
  }
  const { requiresApproval, initialElo } = await entry.findSettings()
  const memberId = requiresApproval
    ? await requestEntry(entry, choice)
    : await enterNow(entry, choice, { userId, initialElo })
  if (rulesVersion !== null) await entry.acceptRules(memberId, rulesVersion)
  return requiresApproval ? "pending" : "active"
}

async function requestEntry(
  entry: EntryInProgress,
  choice: RequestedChoice
): Promise<string> {
  if (choice.kind === "existing") await holdPlayer(entry, choice.playerId)
  return entry.addRequest(choice)
}

async function enterNow(
  entry: EntryInProgress,
  choice: RequestedChoice,
  { userId, initialElo }: { userId: string; initialElo: number }
): Promise<string> {
  const playerId = await takePlayer(entry, choice, initialElo)
  const memberId = await entry.addMember()
  await entry.record({
    action: "member_joined",
    targetId: memberId,
    data: { userId, playerId },
  })
  return memberId
}

async function takePlayer(
  entry: EntryInProgress,
  choice: RequestedChoice,
  initialElo: number
): Promise<string> {
  if (choice.kind === "new") {
    return entry.createPlayer(newcomerPlayer(choice, initialElo))
  }
  await holdPlayer(entry, choice.playerId)
  await entry.linkPlayer(choice.playerId)
  return choice.playerId
}

/** One answer for every reason, so that nobody learns which ids exist elsewhere. */
async function holdPlayer(
  entry: EntryInProgress,
  playerId: string
): Promise<void> {
  if (!(await entry.holdPlayer(playerId))) throw new PlayerAlreadyClaimedError()
}

function namedChoice(
  { accountName }: EntryInProgress,
  choice: JoinChoice
): RequestedChoice {
  const name = visibleAccountName(accountName)
  if (!name) throw new AccountNameRequiredError()
  return toRequestedChoice(choice, name)
}
