import sharp, { type Sharp } from "sharp"
import { describe, expect, it, vi } from "vitest"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import { SharpSquareImage, SharpWholeImage } from "./sharp-images.js"

const RED = { r: 255, g: 0, b: 0 }
const GREEN = { r: 0, g: 255, b: 0 }
const BLUE = { r: 0, g: 0, b: 255 }

const images = new SharpSquareImage()
const photos = new SharpWholeImage()

function picture(width: number, height: number, background = RED): Sharp {
  return sharp({ create: { width, height, channels: 3, background } })
}

/** Three stacked bands: red, green and blue. */
async function bands(width: number, bandHeight: number): Promise<Sharp> {
  const band = (color: typeof RED) =>
    picture(width, bandHeight, color).png().toBuffer()
  return picture(width, bandHeight * 3).composite([
    { input: await band(GREEN), top: bandHeight, left: 0 },
    { input: await band(BLUE), top: bandHeight * 2, left: 0 },
  ])
}

function noise(width: number, height: number): Sharp {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      noise: { type: "gaussian", mean: 128, sigma: 50 },
      background: RED,
    },
  })
}

async function pixelAt(content: Uint8Array, left: number, top: number) {
  const pixel = await sharp(content)
    .extract({ left, top, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer()
  const strongest = Math.max(...pixel)
  return ["red", "green", "blue"][pixel.indexOf(strongest)]
}

describe("SharpSquareImage (RN-240)", () => {
  it.each([
    ["wide", 1600, 900, 512],
    ["tall", 900, 1600, 512],
    ["small", 300, 200, 200],
    ["thin", 1000, 1, 1],
  ])("makes a %s picture square, up to 512 px", async (_c, w, h, side) => {
    const input = await picture(w, h).jpeg().toBuffer()

    expect(await sharp(await images.process(input)).metadata()).toMatchObject({
      width: side,
      height: side,
    })
  })

  it("keeps the center", async () => {
    const input = await (await bands(100, 100)).png().toBuffer()
    const output = await images.process(input)

    expect(await pixelAt(output, 50, 5)).toBe("green")
    expect(await pixelAt(output, 50, 95)).toBe("green")
  })

  it("applies the rotation of the camera", async () => {
    // Orientation 6 asks for 90 degrees clockwise: the top goes to the right.
    const input = await (
      await bands(90, 30)
    )
      .png()
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const output = await images.process(input)

    expect(await pixelAt(output, 85, 45)).toBe("red")
    expect(await pixelAt(output, 5, 45)).toBe("blue")
  })
})

describe("SharpWholeImage (RN-242)", () => {
  it.each([
    ["wide", 3200, 1000, 1600, 500],
    ["tall", 1000, 3200, 500, 1600],
    ["exact", 1600, 1600, 1600, 1600],
    ["small", 300, 200, 300, 200],
  ])(
    "fits a %s picture in 1600 px, without a cut",
    async (_case, w, h, width, height) => {
      const input = await picture(w, h).jpeg().toBuffer()

      expect(await sharp(await photos.process(input)).metadata()).toMatchObject(
        { format: "webp", width, height }
      )
    }
  )

  it("keeps the borders", async () => {
    const input = await (await bands(100, 100)).png().toBuffer()
    const output = await photos.process(input)

    expect(await pixelAt(output, 50, 5)).toBe("red")
    expect(await pixelAt(output, 50, 295)).toBe("blue")
  })

  it("applies the rotation of the camera", async () => {
    const stored = await bands(120, 30)
    const input = await stored
      .jpeg({ quality: 100 })
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const output = await photos.process(input)

    const { width, height, orientation } = await sharp(output).metadata()
    expect([width, height, orientation]).toEqual([90, 120, undefined])
    expect(await pixelAt(output, 85, 60)).toBe("red")
    expect(await pixelAt(output, 5, 60)).toBe("blue")
  })
})

describe.each([
  ["SharpSquareImage", images],
  ["SharpWholeImage", photos],
])("%s (RN-183)", (_name, images) => {
  it.each(["jpeg", "png", "webp"] as const)(
    "turns a %s into a webp",
    async (format) => {
      const input = await picture(40, 40).toFormat(format).toBuffer()

      expect(await sharp(await images.process(input)).metadata()).toMatchObject(
        { format: "webp", width: 40, height: 40 }
      )
    }
  )

  it("drops the location and every other metadata", async () => {
    const input = await picture(40, 40)
      .withExif({
        IFD0: { Make: "Phone" },
        IFD3: {
          GPSLatitudeRef: "S",
          GPSLatitude: "23/1 33/1 0/1",
          GPSLongitudeRef: "W",
          GPSLongitude: "46/1 38/1 0/1",
        },
      })
      .withXmp("<x:xmpmeta xmlns:x='adobe:ns:meta/'>home</x:xmpmeta>")
      .withIccProfile("p3")
      .jpeg()
      .toBuffer()
    expect(await sharp(input).metadata()).toMatchObject({
      exif: expect.any(Buffer),
      xmp: expect.any(Buffer),
      icc: expect.any(Buffer),
    })

    const output = await sharp(await images.process(input)).metadata()

    expect(output.exif).toBeUndefined()
    expect(output.xmp).toBeUndefined()
    expect(output.icc).toBeUndefined()
    expect(output.iptc).toBeUndefined()
  })

  it.each([
    [
      "an SVG",
      async () =>
        Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>`
        ),
    ],
    ["a GIF", () => picture(9, 9).gif().toBuffer()],
    ["a TIFF", () => picture(9, 9).tiff().toBuffer()],
    ["an AVIF", () => picture(16, 16).avif().toBuffer()],
    ["a text", async () => Buffer.from("photo.jpg")],
    ["nothing", async () => Buffer.alloc(0)],
  ])("refuses %s", async (_case, input) => {
    await expect(images.process(await input())).rejects.toBeInstanceOf(
      InvalidImageError
    )
  })

  it("keeps no decoded image in the libvips cache", () => {
    expect(sharp.cache().items.max).toBe(0)
  })

  it("gives each image a time limit", async () => {
    const input = await picture(9, 9).png().toBuffer()
    const timeout = vi.spyOn(
      Object.getPrototypeOf(sharp(input)) as Sharp,
      "timeout"
    )

    await images.process(input)

    expect(timeout).toHaveBeenCalledWith({ seconds: 10 })
    timeout.mockRestore()
  })

  it.each(["jpeg", "png", "webp"] as const)(
    "refuses a truncated %s",
    async (format) => {
      const whole = await noise(300, 300).toFormat(format).toBuffer()
      const half = whole.subarray(0, whole.length / 2)

      await expect(images.process(half)).rejects.toBeInstanceOf(
        InvalidImageError
      )
    }
  )

  it("refuses a small file that opens into too many pixels", async () => {
    const bomb = await picture(8001, 8001).png().toBuffer()
    expect(bomb.length).toBeLessThan(1024 * 1024)

    await expect(images.process(bomb)).rejects.toBeInstanceOf(InvalidImageError)
  })
})
