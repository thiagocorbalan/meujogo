import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { AUTHENTICATE_REQUEST } from "./kernel/authenticate-request.js"
import { UnauthenticatedError } from "./kernel/domain-error.js"
import {
  ImageQueueFullError,
  ImageTooLargeError,
  InvalidImageError,
} from "./kernel/image-errors.js"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "./modules/auth/domain/auth-errors.js"

import { PlayerHasHistoryError } from "./modules/players/domain/player-errors.js"
import {
  DefaultVenueRequiredError,
  NotEnoughDefaultVestsError,
  VenueArchivedError,
  VenueHasSessionsError,
  VenuesBusyError,
} from "./modules/venues/domain/venue-errors.js"

const ENV = {
  NODE_ENV: "development",
  DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
  BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
  BETTER_AUTH_URL: "http://localhost:5000",
  WEB_ORIGIN: "http://localhost:8080",
}

let failure: Error
let app: INestApplication
let url: string

beforeAll(async () => {
  for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value)
  // The module validates the environment while it is being imported.
  const { AppModule } = await import("./app.module.js")
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AUTHENTICATE_REQUEST)
    .useValue({ execute: () => Promise.reject(failure) })
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/me`
})

afterAll(async () => {
  await app?.close()
  vi.unstubAllEnvs()
})

describe("AppModule images", () => {
  it("serves /uploads without asking for a session (RN-240)", async () => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL("/uploads/missing.webp", url))

    expect(response.status).toBe(404)
  })
})

describe("AppModule venues", () => {
  it("asks for a session on the venues of a group", async () => {
    failure = new UnauthenticatedError()

    const response = await fetch(new URL("/groups/racha/venues", url))

    expect(response.status).toBe(401)
  })
})

describe("AppModule error filters", () => {
  it.each([
    [new UnauthenticatedError(), 401, "unauthenticated"],
    [new SignInCodeRateLimitedError(), 429, "sign_in_code_rate_limited"],
    [new InvalidEmailAddressError(), 400, "invalid_email"],
    [new InvalidImageError(), 400, "invalid_image"],
    [new ImageTooLargeError(), 413, "image_too_large"],
    [new ImageQueueFullError(), 503, "image_queue_full"],
    [new PlayerHasHistoryError(), 409, "player_has_history"],
    [new NotEnoughDefaultVestsError(3), 400, "not_enough_default_vests"],
    [new DefaultVenueRequiredError(), 409, "default_venue_required"],
    [new VenueHasSessionsError(), 409, "venue_has_sessions"],
    [new VenueArchivedError(), 409, "venue_archived"],
    [new VenuesBusyError(), 503, "venues_busy"],
    [new Error("boom"), 500, "internal_error"],
  ])("answer %o with %i and %s", async (error, status, code) => {
    failure = error

    const response = await fetch(url)

    expect(response.status).toBe(status)
    expect(await response.json()).toMatchObject({ code })
  })

  it.each([
    [new InvalidEmailAddressError(), "Informe um e-mail válido."],
    [new InvalidImageError(), "Só imagem, até 5 MB."],
    [
      new ImageQueueFullError(),
      "Muitas imagens chegando ao mesmo tempo. Tente de novo em instantes.",
    ],
    [new ImageTooLargeError(), "Só imagem, até 5 MB."],
    [
      new PlayerHasHistoryError(),
      "Este jogador tem jogos no histórico. Dá para inativar.",
    ],
    [
      new NotEnoughDefaultVestsError(3),
      "Faltam cores para o máximo de times do grupo.",
    ],
    [
      new VenuesBusyError(),
      "Muita coisa mudando nas quadras agora. Tenta de novo.",
    ],
  ])("use the text of %o", async (error, message) => {
    failure = error

    expect(await (await fetch(url)).json()).toMatchObject({ message })
  })
})
