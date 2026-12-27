import { afterEach, expect, it } from "vitest"
import { cropImage, openImage } from "./crop-image.ts"
import { stubImages } from "./testing.ts"

let stub: ReturnType<typeof stubImages>
afterEach(() => stub.restore())

const file = new File(["foto"], "time.png", { type: "image/png" })

it("draws only the chosen square, no larger than what the server keeps", async () => {
  stub = stubImages({ width: 4000, height: 3000 })
  const { image, close } = await openImage(file)

  const cropped = await cropImage(image, { x: 500, y: 0, width: 3000, height: 3000 }, "emblema")

  expect(stub.drawn).toEqual([{ from: [500, 0, 3000, 3000], side: 512 }])
  expect([cropped.name, cropped.type]).toEqual(["emblema.webp", "image/webp"])
  close()
  expect(stub.heldUrls.size).toBe(0)
})

it("never enlarges a tiny image", async () => {
  stub = stubImages({ width: 1, height: 900 })
  const { image } = await openImage(file)

  await cropImage(image, { x: 0, y: 450, width: 1, height: 1 }, "emblema")

  expect(stub.drawn).toEqual([{ from: [0, 450, 1, 1], side: 1 }])
})

it("names the file after the type the browser could generate", async () => {
  stub = stubImages({ width: 100, height: 100 })
  HTMLCanvasElement.prototype.toBlob = (done) => done(new Blob(["png"], { type: "image/png" }))
  const { image } = await openImage(file)

  const cropped = await cropImage(image, { x: 0, y: 0, width: 100, height: 100 }, "emblema")

  expect([cropped.name, cropped.type]).toEqual(["emblema.png", "image/png"])
})

it.each([
  ["that does not decode", { width: 100, height: 100, isBroken: true }],
  ["without a size", { width: 0, height: 0 }],
])("refuses an image %s and frees it", async (_case, size) => {
  stub = stubImages(size)

  await expect(openImage(file)).rejects.toThrow()

  expect(stub.heldUrls.size).toBe(0)
})
