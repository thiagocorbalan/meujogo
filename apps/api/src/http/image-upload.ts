import {
  PayloadTooLargeException,
  UseInterceptors,
  createParamDecorator,
  type CallHandler,
  type ExecutionContext,
} from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import type { IncomingMessage } from "node:http"
import { finalize } from "rxjs"
import {
  ImageQueueFullError,
  ImageTooLargeError,
  InvalidImageError,
} from "../kernel/image-errors.js"
import { MAX_IMAGES_IN_FLIGHT } from "../kernel/image-store.js"

const FILE_FIELD = "file"
const MAX_FILE_BYTES = 5 * 1024 * 1024

// Shared by every route: Nest creates one interceptor per module.
let imagesInFlight = 0

interface UploadRequest {
  file?: { buffer: Uint8Array }
}

class ImageUploadInterceptor extends FileInterceptor(FILE_FIELD, {
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
}) {
  override async intercept(context: ExecutionContext, next: CallHandler) {
    if (imagesInFlight >= MAX_IMAGES_IN_FLIGHT) {
      context.switchToHttp().getRequest<IncomingMessage>().resume()
      throw new ImageQueueFullError()
    }
    imagesInFlight += 1
    const release = () => {
      imagesInFlight -= 1
    }
    try {
      const response = await super.intercept(context, next)
      return response.pipe(finalize(release))
    } catch (error) {
      release()
      if (error instanceof PayloadTooLargeException) {
        throw new ImageTooLargeError()
      }
      throw error
    }
  }
}

/** Receives one image in the `file` field; the route reads it with `@UploadedImage()`. */
export function ReceiveImage() {
  return UseInterceptors(ImageUploadInterceptor)
}

export const UploadedImage = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Uint8Array => {
    const { file } = context.switchToHttp().getRequest<UploadRequest>()
    if (!file) throw new InvalidImageError()
    return file.buffer
  }
)
