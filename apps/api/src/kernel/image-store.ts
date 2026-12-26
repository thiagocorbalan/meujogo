export const IMAGE_STORE = Symbol("ImageStore")

/** Each one holds up to 5 MB from the upload until it is stored. */
export const MAX_IMAGES_IN_FLIGHT = 16

export interface ImageStore {
  /** Remakes the picture as a square without metadata and returns its key. */
  save(content: Uint8Array): Promise<string>
  /** Never rejects: a failed delete goes to the log. */
  delete(key: string): Promise<void>
  urlOf(key: string): string
}
