import type { NestExpressApplication } from "@nestjs/platform-express"
import { toNodeHandler } from "better-auth/node"

export interface HttpOptions {
  webOrigin: string
  authHandler: (request: Request) => Promise<Response>
}

export function configureHttp(
  app: NestExpressApplication,
  { webOrigin, authHandler }: HttpOptions
): void {
  app.disable("x-powered-by")
  app.enableCors({ origin: [webOrigin], credentials: true })
  // Better Auth reads the raw body itself, so the JSON parser is mounted only after its handler.
  app
    .getHttpAdapter()
    .getInstance()
    .all("/api/auth/{*path}", toNodeHandler(authHandler))
  app.useBodyParser("json")
}
