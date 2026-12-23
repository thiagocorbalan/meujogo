import { NestFactory } from "@nestjs/core"
import { ConfigService } from "@nestjs/config"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { AppModule } from "./app.module.js"
import type { Env } from "./config/env.js"
import { configureHttp } from "./configure-http.js"
import { BETTER_AUTH } from "./modules/auth/auth.module.js"
import type { Auth } from "./modules/auth/infrastructure/better-auth/create-auth.js"
import { withApiErrorBody } from "./modules/auth/presentation/auth-error-response.js"

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  })
  app.enableShutdownHooks()
  const config = app.get<ConfigService<Env, true>>(ConfigService)

  configureHttp(app, {
    webOrigin: config.get("WEB_ORIGIN", { infer: true }),
    authHandler: withApiErrorBody(app.get<Auth>(BETTER_AUTH).handler),
  })

  await app.listen(config.get("PORT", { infer: true }))
}

await bootstrap()
