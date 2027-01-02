import { chmod, mkdir, readdir, stat, writeFile } from "node:fs/promises"
import type { SavedPrivateImage } from "../../../kernel/private-image-store.js"
import type { PrivateImageFiles } from "../application/ports/image-files.js"
import { ownerOfImage } from "../domain/image-key.js"
import { DiskImageFiles, isMissingFile } from "./disk-image-files.js"

const ONLY_OWNER_ENTERS = 0o700
const ONLY_OWNER_READS = 0o600

/** No other account of the machine opens what is saved here. */
export class PrivateDiskImageFiles
  extends DiskImageFiles
  implements PrivateImageFiles
{
  override async write(key: string, content: Uint8Array): Promise<void> {
    await mkdir(this.directory, { recursive: true })
    // The mode of `mkdir` would also go to the parents, and not to a folder that exists.
    await chmod(this.directory, ONLY_OWNER_ENTERS)
    await writeFile(this.pathOf(key), content, {
      flag: "wx",
      mode: ONLY_OWNER_READS,
    })
  }

  async listSavedBefore(instant: Date): Promise<SavedPrivateImage[]> {
    const images: SavedPrivateImage[] = []
    for (const key of await this.listFiles()) {
      const ownerId = ownerOfImage(key)
      if (!ownerId) continue
      const savedAt = await this.savedAtOf(key)
      if (savedAt && savedAt < instant) images.push({ key, ownerId })
    }
    return images
  }

  private async listFiles(): Promise<string[]> {
    try {
      const entries = await readdir(this.directory, { withFileTypes: true })
      return entries.filter((entry) => entry.isFile()).map(({ name }) => name)
    } catch (error) {
      if (isMissingFile(error)) return []
      throw error
    }
  }

  private async savedAtOf(key: string): Promise<Date | null> {
    try {
      return (await stat(this.pathOf(key))).mtime
    } catch {
      // Gone or unreadable: it must not hide the others.
      return null
    }
  }
}
