import { Inject, Injectable } from "@nestjs/common"
import {
  memberListSchema,
  memberSchema,
  type MemberList,
  type Member as MemberResponse,
} from "@meujogo/shared"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import type { Member } from "../domain/member.js"

@Injectable()
export class MemberPresenter {
  constructor(@Inject(IMAGE_STORE) private readonly images: ImageStore) {}

  one(member: Member): MemberResponse {
    return memberSchema.parse(this.fieldsOf(member))
  }

  many(members: readonly Member[]): MemberList {
    return memberListSchema.parse({
      members: members.map((member) => this.fieldsOf(member)),
    })
  }

  private fieldsOf({ player, ...member }: Member) {
    return {
      ...member,
      player: player && {
        ...player,
        avatarUrl: player.avatarKey && this.images.urlOf(player.avatarKey),
      },
    }
  }
}
