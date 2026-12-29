import { Inject, Injectable } from "@nestjs/common"
import {
  playerListSchema,
  playerSchema,
  playerWithAttributesListSchema,
  playerWithAttributesSchema,
  type Player as PlayerResponse,
  type PlayerList,
  type PlayerWithAttributes,
  type PlayerWithAttributesList,
} from "@meujogo/shared"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { hasMinimumRole } from "../../../kernel/group-role.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import type { Player } from "../domain/player.js"

export interface Reader {
  group: GroupAccess
  user: AuthenticatedUser
}

/** The schema chosen by the role is what keeps the attributes from leaving. */
@Injectable()
export class PlayerPresenter {
  constructor(@Inject(IMAGE_STORE) private readonly images: ImageStore) {}

  one(player: Player, reader: Reader): PlayerResponse | PlayerWithAttributes {
    const schema = seesAttributes(reader)
      ? playerWithAttributesSchema
      : playerSchema
    return schema.parse(this.fieldsOf(player, reader))
  }

  many(
    players: readonly Player[],
    reader: Reader
  ): PlayerList | PlayerWithAttributesList {
    const schema = seesAttributes(reader)
      ? playerWithAttributesListSchema
      : playerListSchema
    return schema.parse({
      players: players.map((player) => this.fieldsOf(player, reader)),
    })
  }

  private fieldsOf(player: Player, { user }: Reader) {
    return {
      ...player,
      attributesRatedAt: player.attributesRatedAt?.toISOString() ?? null,
      avatarUrl: player.avatarKey && this.images.urlOf(player.avatarKey),
      hasAccount: player.userId !== null,
      isMe: player.userId === user.id,
      isRemoved: player.removedAt !== null,
    }
  }
}

function seesAttributes({ group }: Reader): boolean {
  return hasMinimumRole(group.role, "admin")
}
