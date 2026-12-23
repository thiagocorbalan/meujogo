import { Module } from "@nestjs/common"
import { ConfigModule } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { validateEnv } from "./config/env.js"
import { DbModule } from "./db/db.module.js"
import { HealthModule } from "./health/health.module.js"
import { AuthModule } from "./modules/auth/auth.module.js"
import { UnexpectedErrorFilter } from "./unexpected-error.filter.js"

@Module({
  imports: [
    // The env file is loaded by node --env-file, so Nest only validates what is already set.
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateEnv,
    }),
    DbModule,
    HealthModule,
    AuthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: UnexpectedErrorFilter }],
})
export class AppModule {}
