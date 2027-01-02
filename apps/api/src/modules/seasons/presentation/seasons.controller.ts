import { Controller, Get } from "@nestjs/common"
import type { SeasonList } from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ListSeasons } from "../application/list-seasons.js"

@Controller("groups/:slug/seasons")
export class SeasonsController {
  constructor(private readonly listSeasons: ListSeasons) {}

  @Get()
  @RequireGroupRole("player")
  async list(@CurrentGroup() { groupId }: GroupAccess): Promise<SeasonList> {
    return { seasons: await this.listSeasons.execute(groupId) }
  }
}
