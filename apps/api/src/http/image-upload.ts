import {
  PayloadTooLargeException,
  UseInterceptors,
  createParamDecorator,
  type CallHandler,
  type ExecutionContext,
} from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import {
  ImageTooLargeError,
  InvalidImageError,
} from "../kernel/image-errors.js"

const FILE_FIELD = "file"
const MAX_FILE_BYTES = 5 * 1024 * 1024

interface UploadRequest {
  file?: { buffer: Uint8Array }
}

class ImageUploadInterceptor extends FileInterceptor(FILE_FIELD, {
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
}) {
  override async intercept(context: ExecutionContext, next: CallHandler) {
    try {
      return await super.intercept(context, next)
    } catch (error) {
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
