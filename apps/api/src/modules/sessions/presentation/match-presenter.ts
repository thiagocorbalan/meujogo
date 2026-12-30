import { Inject, Injectable } from "@nestjs/common"
import type { Match as MatchResponse } from "@meujogo/shared"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { GetMatch } from "../application/get-match.js"
import type { MatchRef } from "../application/ports/match-store.js"
import { toMatchResponse } from "./match-response.js"

@Injectable()
export class MatchPresenter {
  constructor(
    private readonly getMatch: GetMatch,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
  ) {}

  /** The whole match, for the account of who reads. */
  async show(
    ref: MatchRef,
    { id: userId }: Pick<AuthenticatedUser, "id">
  ): Promise<MatchResponse> {
    const view = await this.getMatch.execute(ref, userId)
    return toMatchResponse(view, { userId, images: this.images })
  }
}
