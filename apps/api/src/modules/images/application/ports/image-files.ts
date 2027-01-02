import type { SavedPrivateImage } from "../../../../kernel/private-image-store.js"

export const IMAGE_FILES = Symbol("ImageFiles")

export interface ImageFiles {
  write(key: string, content: Uint8Array): Promise<void>
  read(key: string): Promise<Uint8Array | null>
  /** Removing a file that does not exist is not an error. */
  remove(key: string): Promise<void>
}

export interface PrivateImageFiles extends ImageFiles {
  /** Only what has the name of a private key. */
  listSavedBefore(instant: Date): Promise<SavedPrivateImage[]>
}
