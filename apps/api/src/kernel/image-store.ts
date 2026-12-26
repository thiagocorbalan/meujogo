export const IMAGE_STORE = Symbol("ImageStore")

export interface ImageStore {
  /** Remakes the picture as a square without metadata and returns its key. */
  save(content: Uint8Array): Promise<string>
  /** Never rejects: a failed delete goes to the log. */
  delete(key: string): Promise<void>
  urlOf(key: string): string
}
