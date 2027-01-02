import { chmod, mkdir, readdir, stat, writeFile } from "node:fs/promises"
import type { PrivateImageFiles } from "../application/ports/image-files.js"
import { isImageKey } from "../domain/image-key.js"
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
      ...{ flag: "wx", mode: ONLY_OWNER_READS },
    })
  }

  async listSavedBefore(instant: Date): Promise<string[]> {
    const keys: string[] = []
    for (const key of await this.listKeys()) {
      const savedAt = await this.savedAtOf(key)
      if (savedAt && savedAt < instant) keys.push(key)
    }
    return keys
  }

  private async listKeys(): Promise<string[]> {
    try {
      const entries = await readdir(this.directory, { withFileTypes: true })
      return entries
        .filter((entry) => entry.isFile() && isImageKey(entry.name))
        .map(({ name }) => name)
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
