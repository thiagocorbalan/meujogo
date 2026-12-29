import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { GetGroupRules } from "./application/get-group-rules.js"
import { MarkGroupRulesSeen } from "./application/mark-group-rules-seen.js"
import {
  GROUP_RULES_REPOSITORY,
  type GroupRulesRepository,
} from "./application/ports/group-rules-repository.js"
import { SaveGroupRules } from "./application/save-group-rules.js"
import { DrizzleGroupRulesRepository } from "./infrastructure/drizzle-group-rules-repository.js"
import { RulesController } from "./presentation/rules.controller.js"

const providers: Provider[] = [
  {
    provide: GROUP_RULES_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGroupRulesRepository(db),
  },
  {
    provide: GetGroupRules,
    inject: [GROUP_RULES_REPOSITORY],
    useFactory: (rules: GroupRulesRepository) => new GetGroupRules(rules),
  },
  {
    provide: SaveGroupRules,
    inject: [GROUP_RULES_REPOSITORY],
    useFactory: (rules: GroupRulesRepository) => new SaveGroupRules(rules),
  },
  {
    provide: MarkGroupRulesSeen,
    inject: [GROUP_RULES_REPOSITORY],
    useFactory: (rules: GroupRulesRepository) => new MarkGroupRulesSeen(rules),
  },
]

@Module({ controllers: [RulesController], providers })
export class RulesModule {}
