export const IMAGE_PROCESSOR = Symbol("ImageProcessor")

export interface ImageProcessor {
  /** Throws `InvalidImageError` when the content is not an accepted image. */
  process(content: Uint8Array): Promise<Uint8Array>
}
