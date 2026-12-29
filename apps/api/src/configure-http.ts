import { ConfigService } from "@nestjs/config"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { toNodeHandler } from "better-auth/node"
import type { Env } from "./config/env.js"
import { concealMalformedAdminPath } from "./http/conceal-malformed-admin-path.js"
import { AuthModule } from "./modules/auth/auth.module.js"

export function configureHttp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService)
  app.disable("x-powered-by")
  app.enableCors({
    origin: [config.get("WEB_ORIGIN", { infer: true })],
    credentials: true,
  })
  app.use("/admin", concealMalformedAdminPath)
  // Better Auth reads the raw body itself, so the JSON parser is mounted only after its handler.
  app
    .getHttpAdapter()
    .getInstance()
    .all("/api/auth/{*path}", toNodeHandler(AuthModule.httpHandler(app)))
  app.useBodyParser("json")
}
