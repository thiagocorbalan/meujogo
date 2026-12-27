import {
  Global,
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type Provider,
} from "@nestjs/common"
import { FEATURE_FLAG_KEYS } from "@meujogo/shared"
import { DATABASE, type Database } from "../../db/database.js"
import { FEATURE_FLAGS } from "../../kernel/feature-flags.js"
import { ChangeFlagDefault } from "./application/change-flag-default.js"
import { CreateFlag } from "./application/create-flag.js"
import { EvaluateFlags } from "./application/evaluate-flags.js"
import { ListFlags } from "./application/list-flags.js"
import {
  FLAG_REPOSITORY,
  type FlagRepository,
} from "./application/ports/flag-repository.js"
import {
  GROUP_FLAG_READER,
  type GroupFlagReader,
} from "./application/ports/group-flag-reader.js"
import { RemoveFlagOverride } from "./application/remove-flag-override.js"
import { RemoveFlag } from "./application/remove-flag.js"
import { SetFlagOverride } from "./application/set-flag-override.js"
import { DrizzleFlagRepository } from "./infrastructure/drizzle-flag-repository.js"
import { DrizzleGroupFlagReader } from "./infrastructure/drizzle-group-flag-reader.js"
import { RequestCachedGroupFlags } from "./infrastructure/request-cached-group-flags.js"
import { FlagsController } from "./presentation/flags.controller.js"

const providers: Provider[] = [
  {
    provide: GROUP_FLAG_READER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGroupFlagReader(db),
  },
  {
    provide: RequestCachedGroupFlags,
    inject: [GROUP_FLAG_READER],
    useFactory: (flags: GroupFlagReader) => new RequestCachedGroupFlags(flags),
  },
  {
    provide: FEATURE_FLAGS,
    inject: [RequestCachedGroupFlags],
    useFactory: (flags: RequestCachedGroupFlags) => new EvaluateFlags(flags),
  },
  {
    provide: FLAG_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleFlagRepository(db),
  },
  {
    provide: ListFlags,
    inject: [FLAG_REPOSITORY],
    useFactory: (flags: FlagRepository) => new ListFlags(flags),
  },
  {
    provide: CreateFlag,
    inject: [FLAG_REPOSITORY],
    useFactory: (flags: FlagRepository) => new CreateFlag(flags),
  },
  {
    provide: ChangeFlagDefault,
    inject: [FLAG_REPOSITORY],
    useFactory: (flags: FlagRepository) => new ChangeFlagDefault(flags),
  },
  {
    provide: RemoveFlag,
    inject: [FLAG_REPOSITORY],
    useFactory: (flags: FlagRepository) =>
      new RemoveFlag(flags, FEATURE_FLAG_KEYS),
  },
  {
    provide: SetFlagOverride,
    inject: [FLAG_REPOSITORY],
    useFactory: (flags: FlagRepository) => new SetFlagOverride(flags),
  },
  {
    provide: RemoveFlagOverride,
    inject: [FLAG_REPOSITORY],
    useFactory: (flags: FlagRepository) => new RemoveFlagOverride(flags),
  },
]

@Global()
@Module({ controllers: [FlagsController], providers, exports: [FEATURE_FLAGS] })
export class FlagsModule implements NestModule {
  constructor(private readonly flags: RequestCachedGroupFlags) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply((_request: unknown, _response: unknown, next: () => void) => {
        this.flags.runRequest(next)
      })
      .forRoutes("{*path}")
  }
}
