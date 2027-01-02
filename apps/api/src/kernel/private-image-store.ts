export const PRIVATE_IMAGE_STORE = Symbol("PrivateImageStore")

/** For a picture that has no public address: who reads it was authorized before. */
export interface PrivateImageStore {
  /** Remakes the picture whole, without metadata, and returns its key. */
  save(content: Uint8Array): Promise<string>
  /** `null` when the file is not there. */
  read(key: string): Promise<Uint8Array | null>
  /** Never rejects: a failed delete goes to the log, without the key. */
  delete(key: string): Promise<void>
}
