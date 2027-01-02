import { z } from "zod"
import { BY_MATCH, COMMANDS, createStorage, DATABASE, DEVICE, SNAPSHOTS } from "./device-storage"
import { ACTIVE_ACCOUNT } from "./device-snapshots"

const accountIdSchema = z.string().min(1)

/** One for the whole page, because what is said through a channel is not heard by the same one. */
let channel: BroadcastChannel | null = null

function channelOfPage(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null
  return (channel ??= new BroadcastChannel(`${DATABASE} erased`))
}

/** Everything of the account, in any match, also what only a newer version of the app can read. All of it or nothing. */
export async function eraseFromDevice(accountId: string): Promise<void> {
  const storage = createStorage(COMMANDS, SNAPSHOTS, DEVICE)
  try {
    await storage.run("readwrite", (commands, snapshots, device) => {
      // Any list comes after any text, so this goes through every match.
      const ofAccount = IDBKeyRange.bound([accountId], [accountId, []])
      snapshots.delete(ofAccount)
      const reading = commands.index(BY_MATCH).openCursor(ofAccount)
      reading.onsuccess = () => {
        reading.result?.delete()
        reading.result?.continue()
      }
      const active = device.get(ACTIVE_ACCOUNT)
      active.onsuccess = () => {
        if (active.result === accountId) device.clear()
      }
    })
  } finally {
    storage.close()
  }
}

/** So that they stop keeping anything of it. */
export function tellOtherTabs(accountId: string): void {
  channelOfPage()?.postMessage(accountId)
}

/** The accounts that another tab erased. Returns what stops it. */
export function onErasedElsewhere(listener: (accountId: string) => void): () => void {
  const channel = channelOfPage()
  const listen = ({ data }: MessageEvent<unknown>) => {
    const accountId = accountIdSchema.safeParse(data).data
    if (accountId !== undefined) listener(accountId)
  }
  channel?.addEventListener("message", listen)
  return () => channel?.removeEventListener("message", listen)
}
