import { Logger } from "@nestjs/common"
import { createServer, type AddressInfo, type Socket } from "node:net"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createPool } from "./database.providers.js"

function message(type: string, body: Buffer | string): Buffer {
  const length = Buffer.alloc(4)
  length.writeInt32BE(Buffer.byteLength(body) + 4)
  return Buffer.concat([Buffer.from(type), length, Buffer.from(body)])
}

const SIGNED_IN = Buffer.concat([
  message("R", Buffer.alloc(4)),
  message("Z", "I"),
])
const BEGUN = Buffer.concat([message("C", "BEGIN\0"), message("Z", "T")])
const TERMINATED = message(
  "E",
  "SFATAL\0VFATAL\0C57P01\0Mterminating s3cr3t\0\0"
)

/** A Postgres that accepts anyone and answers every statement as a begin. */
async function listenAsPostgres() {
  const sockets: Socket[] = []
  const server = createServer((socket) => {
    sockets.push(socket)
    socket.on("error", () => {})
    socket.once("data", () => {
      socket.write(SIGNED_IN)
      socket.on("data", (data) => {
        if (String(data).startsWith("Q")) socket.write(BEGUN)
      })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `postgres://user:s3cr3t@127.0.0.1:${String(port)}/app`,
    terminateLast: () => sockets.at(-1)?.end(TERMINATED),
    close: () => server.close(),
  }
}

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

  it("survives a connection that drops in the middle of a transaction", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    const postgres = await listenAsPostgres()
    const pool = createPool(postgres.url)
    const client = await pool.connect()
    await client.query("begin")

    const isOver = new Promise((resolve) => client.once("end", resolve))
    postgres.terminateLast()
    await isOver

    await expect(client.query("commit")).rejects.toThrow("not queryable")
    client.release()
    expect(pool.totalCount).toBe(0)
    expect(String(warn.mock.calls[0]?.[0])).toContain("57P01")
    expect(JSON.stringify(warn.mock.calls)).not.toContain("s3cr3t")

    const next = await pool.connect()
    expect(next.listenerCount("error")).toBe(1)
    next.release()
    const reused = await pool.connect()
    expect(reused).toBe(next)
    expect(reused.listenerCount("error")).toBe(1)
    reused.release()

    await pool.end()
    postgres.close()
  })
})
