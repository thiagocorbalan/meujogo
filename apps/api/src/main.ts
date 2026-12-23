import { NestFactory } from "@nestjs/core"
import { ConfigService } from "@nestjs/config"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { AppModule } from "./app.module.js"
import type { Env } from "./config/env.js"
import { configureHttp } from "./configure-http.js"
import { BETTER_AUTH } from "./modules/auth/auth.module.js"
import type { Auth } from "./modules/auth/infrastructure/better-auth/create-auth.js"
import { withRateLimitedBody } from "./modules/auth/presentation/rate-limited-response.js"

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  })
  app.enableShutdownHooks()
  const config = app.get<ConfigService<Env, true>>(ConfigService)

  configureHttp(app, {
    webOrigin: config.get("WEB_ORIGIN", { infer: true }),
    authHandler: withRateLimitedBody(app.get<Auth>(BETTER_AUTH).handler),
  })

  await app.listen(config.get("PORT", { infer: true }))
}

await bootstrap()
