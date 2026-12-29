import { Inject, Injectable } from "@nestjs/common"
import {
  groupDetailSchema,
  groupListSchema,
  groupSummarySchema,
  type GroupDetail as GroupDetailResponse,
  type GroupList,
  type GroupSummary as GroupSummaryResponse,
} from "@meujogo/shared"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import type { GroupSummary, GroupWithFlags } from "../domain/group.js"

@Injectable()
export class GroupPresenter {
  constructor(@Inject(IMAGE_STORE) private readonly images: ImageStore) {}

  summary(group: GroupSummary): GroupSummaryResponse {
    return groupSummarySchema.parse(this.withEmblemUrl(group))
  }

  list(groups: readonly GroupSummary[]): GroupList {
    return groupListSchema.parse({
      groups: groups.map((group) => this.withEmblemUrl(group)),
    })
  }

  detail(group: GroupWithFlags): GroupDetailResponse {
    return groupDetailSchema.parse(this.withEmblemUrl(group))
  }

  private withEmblemUrl(group: GroupSummary) {
    const { emblemKey } = group
    return { ...group, emblemUrl: emblemKey && this.images.urlOf(emblemKey) }
  }
}
