import sharp, { type Sharp, type SharpOptions } from "sharp"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import type { ImageProcessor } from "../application/ports/image-processor.js"

const SQUARE_SIDE = 512
const WHOLE_SIDE = 1600
const MAX_SECONDS = 10

const INPUT: SharpOptions = {
  autoOrient: true,
  // Fits a 48 megapixel phone picture and stops an image bomb.
  limitInputPixels: 64_000_000,
  // Truncated files still fail; the default also refuses harmless warnings of phone cameras.
  failOn: "error",
}

// The cache does not count what the JPEG decoder holds, so it retains hundreds of megabytes.
sharp.cache(false)

// The other decoders, such as SVG and TIFF, never see untrusted content.
sharp.block({ operation: ["VipsForeignLoad"] })
sharp.unblock({
  operation: [
    "VipsForeignLoadJpegBuffer",
    "VipsForeignLoadPngBuffer",
    "VipsForeignLoadWebpBuffer",
  ],
})

/** The center of the picture, for an avatar or an emblem. */
export class SharpSquareImage implements ImageProcessor {
  process(content: Uint8Array): Promise<Uint8Array> {
    return toWebp(async () => {
      const { width, height } = await sharp(content, INPUT).metadata()
      const side = Math.min(width, height, SQUARE_SIDE)
      return sharp(content, INPUT).resize(side, side)
    })
  }
}

/** The picture without a cut, for a photo with many people. */
export class SharpWholeImage implements ImageProcessor {
  process(content: Uint8Array): Promise<Uint8Array> {
    return toWebp(async () =>
      sharp(content, INPUT).resize(WHOLE_SIDE, WHOLE_SIDE, {
        fit: "inside",
        withoutEnlargement: true,
      })
    )
  }
}

/** Without the metadata, which sharp only keeps when asked to. */
async function toWebp(resize: () => Promise<Sharp>): Promise<Uint8Array> {
  try {
    const resized = await resize()
    return await resized.webp().timeout({ seconds: MAX_SECONDS }).toBuffer()
  } catch {
    throw new InvalidImageError()
  }
}
