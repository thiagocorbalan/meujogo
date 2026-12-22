import { Logger } from "@nestjs/common"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createPool } from "./database.providers.js"

describe("createPool", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("survives an idle client error without logging the driver message", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    const pool = createPool("postgres://user:s3cr3t@localhost:1/app")
    const error = Object.assign(
      new Error("connect to postgres://user:s3cr3t@localhost:1 failed"),
      { code: "ECONNRESET" }
    )

    expect(() => pool.emit("error", error)).not.toThrow()
    expect(warn).toHaveBeenCalledOnce()
    expect(String(warn.mock.calls[0]?.[0])).toContain("ECONNRESET")
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("s3cr3t")

    await pool.end()
  })
})
