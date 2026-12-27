import { Injectable } from "@nestjs/common"
import {
  groupJoinRequestsSchema,
  myJoinRequestsSchema,
  type GroupJoinRequests,
  type MyJoinRequests,
} from "@meujogo/shared"
import type { JoinRequest, MyJoinRequest } from "../domain/join-request.js"
import { InvitePresenter } from "./invite-presenter.js"

@Injectable()
export class JoinRequestPresenter {
  constructor(private readonly invites: InvitePresenter) {}

  mine(requests: readonly MyJoinRequest[]): MyJoinRequests {
    return myJoinRequestsSchema.parse({
      requests: requests.map(({ status, group }) => ({
        groupId: group.id,
        status,
        group: this.invites.group(group),
      })),
    })
  }

  ofGroup(requests: readonly JoinRequest[]): GroupJoinRequests {
    return groupJoinRequestsSchema.parse({
      requests: requests.map(({ choice, requestedAt, ...request }) => ({
        ...request,
        choice:
          choice.kind === "existing"
            ? { ...choice, player: this.invites.player(choice.player) }
            : choice,
        requestedAt: requestedAt.toISOString(),
      })),
    })
  }
}
