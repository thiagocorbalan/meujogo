import { Controller, Get, Param, Res, StreamableFile } from "@nestjs/common"
import type { ServerResponse } from "node:http"
import { ReadImage } from "../application/read-image.js"

// The content of a key never changes, but a deleted picture has to leave the caches.
const IMAGE_HEADERS = new Map([
  ["Cache-Control", "public, max-age=86400, immutable"],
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
    // `@Header` would also reach the 404, and it would be cached too.
    response.setHeaders(IMAGE_HEADERS)
    return new StreamableFile(content, { type: "image/webp" })
  }
}
