import { Controller, Get, Param, Res, StreamableFile } from "@nestjs/common"
import type { ServerResponse } from "node:http"
import { ReadImage } from "../application/read-image.js"

const IMAGE_HEADERS = new Map([
  ["Cache-Control", "public, max-age=31536000, immutable"],
  ["X-Content-Type-Options", "nosniff"],
])

@Controller("uploads")
export class UploadsController {
  constructor(private readonly readImage: ReadImage) {}

  @Get(":key")
  async read(
    @Param("key") key: string,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<StreamableFile> {
    const content = await this.readImage.execute(key)
    // `@Header` would also reach the 404, and it would be cached for a year.
    response.setHeaders(IMAGE_HEADERS)
    return new StreamableFile(content, { type: "image/webp" })
  }
}
