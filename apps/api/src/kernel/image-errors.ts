import { DomainError } from "./domain-error.js"

export class InvalidImageError extends DomainError {
  readonly code = "invalid_image"
}

export class ImageQueueFullError extends DomainError {
  readonly code = "image_queue_full"
}

export class ImageTooLargeError extends DomainError {
  readonly code = "image_too_large"
}
