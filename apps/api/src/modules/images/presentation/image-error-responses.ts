import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  ImageTooLargeError,
  InvalidImageError,
} from "../../../kernel/image-errors.js"

const IMAGE_ONLY = "Só imagem, até 5 MB."

export const IMAGE_ERROR_RESPONSES: DomainErrorResponses = {
  [new InvalidImageError().code]: {
    status: HttpStatus.BAD_REQUEST,
    message: IMAGE_ONLY,
  },
  [new ImageTooLargeError().code]: {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: IMAGE_ONLY,
  },
}
