import type { INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { request } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DomainErrorFilter } from "../../../http/domain-error.filter.js"
import { UnexpectedErrorFilter } from "../../../unexpected-error.filter.js"
import { ReadImage } from "../application/read-image.js"
import { UploadsController } from "./uploads.controller.js"

const KEY = "0123456789abcdef0123456789abcdef.webp"
const OTHER_KEY = "f123456789abcdef0123456789abcdef.webp"
const content = new Uint8Array([82, 73, 70, 70])

let app: INestApplication
let port: number

beforeAll(async () => {
  const files = { read: async (key: string) => (key === KEY ? content : null) }
  const moduleRef = await Test.createTestingModule({
    controllers: [UploadsController],
    providers: [
      { provide: ReadImage, useValue: new ReadImage(files) },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      { provide: APP_FILTER, useFactory: () => new DomainErrorFilter() },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  port = (app.getHttpServer().address() as AddressInfo).port
})

afterAll(async () => {
  await app.close()
})

/** Unlike fetch, sends the path as it is, without resolving `..`. */
function statusOf(path: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    request({ host: "127.0.0.1", port, path }, (response) => {
      response.resume()
      resolve(response.statusCode)
    })
      .on("error", reject)
      .end()
  })
}

describe("GET /uploads/:key (RN-240)", () => {
  it("serves the image without a session, cached for good", async () => {
    const response = await fetch(`http://127.0.0.1:${port}/uploads/${KEY}`)

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/webp")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable"
    )
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(content)
  })

  it("answers 404 to a missing image, without a long cache", async () => {
    const response = await fetch(
      `http://127.0.0.1:${port}/uploads/${OTHER_KEY}`
    )

    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ code: "not_found" })
    expect(response.headers.get("cache-control")).toBeNull()
  })

  it.each([
    "/uploads",
    "/uploads/",
    "/uploads/a.webp",
    `/uploads/${KEY}%00`,
    `/uploads/${KEY}%0A`,
    "/uploads/../package.json",
    "/uploads/..%2fpackage.json",
    "/uploads/%2e%2e%2f%2e%2e%2f.env",
    `/uploads/..%5c${KEY}`,
  ])("answers 404 to %s", async (path) => {
    expect(await statusOf(path)).toBe(404)
  })
})
