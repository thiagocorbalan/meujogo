export const IMAGE_FILES = Symbol("ImageFiles")

export interface ImageFiles {
  write(key: string, content: Uint8Array): Promise<void>
  read(key: string): Promise<Uint8Array | null>
  /** Removing a file that does not exist is not an error. */
  remove(key: string): Promise<void>
}
