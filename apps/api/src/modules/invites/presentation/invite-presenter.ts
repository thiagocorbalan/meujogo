import { Inject, Injectable } from "@nestjs/common"
import {
  groupInviteSchema,
  inviteOptionsSchema,
  invitedGroupSchema,
  type GroupInvite,
  claimablePlayerSchema,
  type ClaimablePlayer as ClaimablePlayerResponse,
  type InvitedGroup as InvitedGroupResponse,
  type InviteOptions as InviteOptionsResponse,
} from "@meujogo/shared"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import type { InviteOptions } from "../application/get-invite-options.js"
import type { ClaimablePlayer } from "../domain/claimable-player.js"
import type { Invite } from "../domain/invite.js"
import type { InvitedGroup } from "../domain/invited-group.js"

/** The schemas are what keeps the rest of the group from who is outside it. */
@Injectable()
export class InvitePresenter {
  constructor(@Inject(IMAGE_STORE) private readonly images: ImageStore) {}

  invite(invite: Invite | null): GroupInvite {
    return groupInviteSchema.parse({
      invite: invite && {
        token: invite.token,
        expiresAt: invite.expiresAt.toISOString(),
      },
    })
  }

  group({ emblemKey, ...group }: InvitedGroup): InvitedGroupResponse {
    return invitedGroupSchema.parse({
      ...group,
      emblemUrl: this.urlOf(emblemKey),
    })
  }

  player({ avatarKey, ...player }: ClaimablePlayer): ClaimablePlayerResponse {
    return claimablePlayerSchema.parse({
      ...player,
      avatarUrl: this.urlOf(avatarKey),
    })
  }

  options(options: InviteOptions): InviteOptionsResponse {
    const { group } = options
    return inviteOptionsSchema.parse({
      ...options,
      group: this.group(group),
      ...(options.situation === "member" && { slug: group.slug }),
      ...(options.situation === "pending" && { groupId: group.id }),
      ...("players" in options && {
        players: options.players.map((player) => this.player(player)),
      }),
    })
  }

  private urlOf(key: string | null): string | null {
    return key && this.images.urlOf(key)
  }
}
