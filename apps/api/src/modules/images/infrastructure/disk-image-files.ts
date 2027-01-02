import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import type { ImageFiles } from "../application/ports/image-files.js"

export class DiskImageFiles implements ImageFiles {
  constructor(protected readonly directory: string) {}

  async write(key: string, content: Uint8Array): Promise<void> {
    await mkdir(this.directory, { recursive: true })
    await writeFile(this.pathOf(key), content, { flag: "wx" })
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      return await readFile(this.pathOf(key))
    } catch (error) {
      if (isMissingFile(error)) return null
      throw error
    }
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true })
  }

  protected pathOf(key: string): string {
    return path.join(this.directory, key)
  }
}

export function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT"
}
