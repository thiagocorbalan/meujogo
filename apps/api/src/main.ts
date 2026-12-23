import { NestFactory } from "@nestjs/core"
import { ConfigService } from "@nestjs/config"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { toNodeHandler } from "better-auth/node"
import { AppModule } from "./app.module.js"
import type { Env } from "./config/env.js"
import { BETTER_AUTH } from "./modules/auth/auth.module.js"
import type { Auth } from "./modules/auth/infrastructure/better-auth/create-auth.js"
import { withRateLimitedBody } from "./modules/auth/presentation/rate-limited-response.js"

async function bootstrap() {
  // Better Auth reads the raw body itself, so the JSON parser is mounted only after its handler.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  })
  app.enableShutdownHooks()
  const config = app.get<ConfigService<Env, true>>(ConfigService)

  app.enableCors({
    origin: [config.get("WEB_ORIGIN", { infer: true })],
    credentials: true,
  })
  app
    .getHttpAdapter()
    .getInstance()
    .all(
      "/api/auth/{*path}",
      toNodeHandler(withRateLimitedBody(app.get<Auth>(BETTER_AUTH).handler))
    )
  app.useBodyParser("json")

  await app.listen(config.get("PORT", { infer: true }))
}

await bootstrap()
