import { normalizeSlug } from "@meujogo/engines"
import {
  DEFAULT_VEST_SET,
  INVALID_REQUEST_ID,
  fromFirstVisible,
} from "@meujogo/shared"
import { canOwnAnotherGroup } from "../../../kernel/group-ownership.js"
import { playerNameFromAccount } from "../../../kernel/player-name.js"
import {
  AccountNameRequiredError,
  GroupLimitReachedError,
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
import type {
  GroupRepository,
  OwnerInCreation,
} from "./ports/group-repository.js"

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
    private readonly groups: Pick<GroupRepository, "createAs">,
    private readonly now: () => Date
  ) {}

  async execute(input: CreateGroupInput): Promise<GroupSummary> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const created = await this.groups.createAs(input.owner.id, (owner) =>
        this.attempt(owner, input)
      )
      if (created) return created
    }
    throw new Error(`No free slug after ${MAX_ATTEMPTS} attempts`)
  }

  /** `null` when someone else took the slug or the id meanwhile. */
  private async attempt(
    owner: OwnerInCreation,
    input: CreateGroupInput
  ): Promise<GroupSummary | null> {
    // Comes before the limit, which the group of this very request may have reached.
    const alreadyCreated = await findRequested(owner, input)
    if (alreadyCreated) return alreadyCreated
    if (!canOwnAnotherGroup(await owner.readOwnership())) {
      throw new GroupLimitReachedError()
    }

    const group = groupFrom(input, this.now())
    const base = baseSlug(normalizeSlug(input.name))
    const slug = firstFreeSlug(base, await owner.findTakenSlugs(base))
    return owner.create({ ...group, slug })
  }
}

async function findRequested(
  owner: OwnerInCreation,
  { requestId, owner: { id } }: CreateGroupInput
): Promise<GroupSummary | null> {
  if (!requestId) return null
  const found = await owner.findOwned(requestId)
  if (!found) return null
  if (found.ownerId !== id) throw new RequestIdRefusedError(INVALID_REQUEST_ID)
  return found.group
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
