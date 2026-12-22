import { Test } from "@nestjs/testing"
import { healthResponseSchema } from "@meujogo/shared"
import { describe, expect, it, vi } from "vitest"
import { DatabaseHealthIndicator } from "../db/database-health.indicator.js"
import { HealthController } from "./health.controller.js"

async function controllerWith(ping: () => Promise<boolean>) {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [{ provide: DatabaseHealthIndicator, useValue: { ping } }],
  }).compile()

  return moduleRef.get(HealthController)
}

describe("HealthController", () => {
  it("reports the database as up", async () => {
    const controller = await controllerWith(async () => true)

    await expect(controller.check()).resolves.toEqual({
      status: "ok",
      db: "up",
    })
  })

  it("reports the database as down without throwing", async () => {
    const controller = await controllerWith(async () => false)

    await expect(controller.check()).resolves.toEqual({
      status: "ok",
      db: "down",
    })
  })

  it("validates the response with the shared schema", async () => {
    const parse = vi.spyOn(healthResponseSchema, "parse")
    const controller = await controllerWith(async () => true)

    await controller.check()

    expect(parse).toHaveBeenCalledWith({ status: "ok", db: "up" })
    parse.mockRestore()
  })
})
