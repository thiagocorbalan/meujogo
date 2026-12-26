import sharp, { type SharpOptions } from "sharp"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import type { ImageProcessor } from "../application/ports/image-processor.js"

const MAX_SIDE = 512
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

export class SharpImageProcessor implements ImageProcessor {
  async process(content: Uint8Array): Promise<Uint8Array> {
    try {
      return await toSquareWebp(content)
    } catch {
      throw new InvalidImageError()
    }
  }
}

async function toSquareWebp(content: Uint8Array): Promise<Uint8Array> {
  const { width, height } = await sharp(content, INPUT).metadata()
  const side = Math.min(width, height, MAX_SIDE)
  return sharp(content, INPUT)
    .resize(side, side)
    .webp()
    .timeout({ seconds: MAX_SECONDS })
    .toBuffer()
}
