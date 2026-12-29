import { normalizeSlug } from "@meujogo/engines"
import {
  DEFAULT_VEST_SET,
  INVALID_REQUEST_ID,
  fromFirstVisible,
} from "@meujogo/shared"
import { playerNameFromAccount } from "../../../kernel/player-name.js"
import {
  AccountNameRequiredError,
  RequestIdRefusedError,
} from "../domain/create-group-errors.js"
import type { GroupSummary, NewGroup } from "../domain/group.js"
import {
  DEFAULT_GROUP_SETTINGS,
  type GroupSettings,
} from "../domain/group-settings.js"
import { openingSeason } from "../domain/opening-season.js"
import {
  openingVenue,
  type OpeningVenueInput,
} from "../domain/opening-venue.js"
import { ownerPlayer } from "../domain/owner-player.js"
import { FREE_PLAN } from "../domain/plan.js"
import { baseSlug, firstFreeSlug } from "../domain/slug.js"
import type { GroupRepository } from "./ports/group-repository.js"

const MAX_ATTEMPTS = 5

const UNNAMED_VENUE: OpeningVenueInput = {
  name: null,
  vestSet: DEFAULT_VEST_SET,
}

export interface CreateGroupInput {
  readonly name: string
  readonly owner: { readonly id: string; readonly name: string | null }
  readonly goalkeeperMode?: GroupSettings["goalkeeperMode"] | undefined
  readonly fieldPlayersPerTeam?: number | undefined
  readonly rotationMode?: GroupSettings["rotationMode"] | undefined
  readonly venue?: OpeningVenueInput | undefined
  readonly requestId?: string | undefined
}

export class CreateGroup {
  constructor(
    private readonly groups: Pick<
      GroupRepository,
      "findTakenSlugs" | "findOwned" | "create"
    >,
    private readonly now: () => Date
  ) {}

  async execute(input: CreateGroupInput): Promise<GroupSummary> {
    const alreadyCreated = await this.findRequested(input)
    if (alreadyCreated) return alreadyCreated

    const group = groupFrom(input, this.now())
    const base = baseSlug(normalizeSlug(input.name))
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const taken = await this.groups.findTakenSlugs(base)
      const slug = firstFreeSlug(base, taken)
      const created =
        (await this.groups.create({ ...group, slug })) ??
        // `create` does not tell which one was taken: the id, by a repeated request, or the slug.
        (await this.findRequested(input))
      if (created) return created
    }
    throw new Error(`No free slug after ${MAX_ATTEMPTS} attempts`)
  }

  private async findRequested({
    requestId,
    owner,
  }: CreateGroupInput): Promise<GroupSummary | null> {
    if (!requestId) return null
    const found = await this.groups.findOwned(requestId)
    if (!found) return null
    if (found.ownerId !== owner.id) {
      throw new RequestIdRefusedError(INVALID_REQUEST_ID)
    }
    return found.group
  }
}

function groupFrom(input: CreateGroupInput, now: Date): Omit<NewGroup, "slug"> {
  const playerName = playerNameFromAccount(
    fromFirstVisible(input.owner.name ?? "")
  )
  if (!playerName) throw new AccountNameRequiredError()
  const settings = settingsFrom(input)
  return {
    ...(input.requestId && { id: input.requestId }),
    name: input.name,
    ownerId: input.owner.id,
    plan: FREE_PLAN,
    settings,
    season: openingSeason(now),
    ownerPlayer: ownerPlayer(playerName, settings.initialElo),
    venue: openingVenue(input.venue ?? UNNAMED_VENUE, settings.maxTeams),
  }
}

function settingsFrom({
  goalkeeperMode = DEFAULT_GROUP_SETTINGS.goalkeeperMode,
  fieldPlayersPerTeam = DEFAULT_GROUP_SETTINGS.fieldPlayersPerTeam,
  rotationMode = DEFAULT_GROUP_SETTINGS.rotationMode,
}: CreateGroupInput): GroupSettings {
  return {
    ...DEFAULT_GROUP_SETTINGS,
    goalkeeperMode,
    fieldPlayersPerTeam,
    rotationMode,
  }
}
