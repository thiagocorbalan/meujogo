import { Controller, Put, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { IMAGE_ERROR_RESPONSES } from "../modules/images/presentation/image-error-responses.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import { DomainErrorFilter } from "./domain-error.filter.js"
import { ReceiveImage, UploadedImage } from "./image-upload.js"

const FIVE_MB = 5 * 1024 * 1024

@Controller("photo")
class PhotoController {
  @Put()
  @ReceiveImage()
  put(@UploadedImage() content: Uint8Array) {
    return { size: content.length }
  }
}

let app: INestApplication
let url: string

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [PhotoController],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(IMAGE_ERROR_RESPONSES),
      },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/photo`
})

afterAll(async () => {
  await app.close()
})

function form(...parts: [string, string | Blob][]): FormData {
  const data = new FormData()
  for (const [name, value] of parts) data.append(name, value)
  return data
}

const fileOf = (size: number) => new File([new Uint8Array(size)], "a.jpg")

async function put(body: FormData | string, headers = {}) {
  const response = await fetch(url, { method: "PUT", body, headers })
  return { status: response.status, body: await response.json() }
}

describe("ReceiveImage (RN-183)", () => {
  it("hands the bytes of the file to the route, up to 5 MB", async () => {
    expect(await put(form(["file", fileOf(FIVE_MB)]))).toEqual({
      status: 200,
      body: { size: FIVE_MB },
    })
  })

  it("refuses one byte above 5 MB with its own code", async () => {
    expect(await put(form(["file", fileOf(FIVE_MB + 1)]))).toMatchObject({
      status: 413,
      body: { code: "image_too_large" },
    })
  })

  it.each([
    ["an empty form", form()],
    ["a text in the place of the file", form(["file", "photo.jpg"])],
    ["another field name", form(["photo", fileOf(1)])],
    ["two files", form(["file", fileOf(1)], ["file", fileOf(1)])],
  ])("refuses %s", async (_case, body) => {
    expect((await put(body)).status).toBe(400)
  })

  it("refuses a body that is not a form as an invalid image", async () => {
    expect(
      await put("{}", { "Content-Type": "application/json" })
    ).toMatchObject({ status: 400, body: { code: "invalid_image" } })
  })
})
