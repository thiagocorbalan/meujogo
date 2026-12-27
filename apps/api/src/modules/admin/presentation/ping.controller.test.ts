import { describe, expect, it } from "vitest"
import { PingController } from "./ping.controller.js"

describe("PingController", () => {
  it("answers ok to read and to write", () => {
    const controller = new PingController()

    expect(controller.read()).toEqual({ ok: true })
    expect(controller.write()).toEqual({ ok: true })
  })
})
