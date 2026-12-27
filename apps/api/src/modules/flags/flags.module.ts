import {
  Global,
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type Provider,
} from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { FEATURE_FLAGS } from "../../kernel/feature-flags.js"
import { EvaluateFlags } from "./application/evaluate-flags.js"
import {
  GROUP_FLAG_READER,
  type GroupFlagReader,
} from "./application/ports/group-flag-reader.js"
import { DrizzleGroupFlagReader } from "./infrastructure/drizzle-group-flag-reader.js"
import { RequestCachedGroupFlags } from "./infrastructure/request-cached-group-flags.js"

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
]

@Global()
@Module({ providers, exports: [FEATURE_FLAGS] })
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
