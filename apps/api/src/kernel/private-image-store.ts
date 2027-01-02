export const PRIVATE_IMAGE_STORE = Symbol("PrivateImageStore")

export interface SavedPrivateImage {
  readonly key: string
  /** The id of what the picture belongs to. */
  readonly ownerId: string
}

/** For a picture that has no public address: who reads it was authorized before. */
export interface PrivateImageStore {
  /** Remakes the picture whole, without metadata, and returns its key. The owner is a uuid. */
  save(ownerId: string, content: Uint8Array): Promise<string>
  /** `null` when the file is not there, or the key is not of a private image. */
  read(key: string): Promise<Uint8Array | null>
  /** Never rejects: a failed delete answers `false` and goes to the log, without the key. */
  delete(key: string): Promise<boolean>
  listSavedBefore(instant: Date): Promise<SavedPrivateImage[]>
}
