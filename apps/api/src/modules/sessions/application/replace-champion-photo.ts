import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireClosed } from "../domain/closing.js"
import type {
  ChampionPhotoReader,
  ChampionPhotoWriter,
} from "./ports/champion-photo-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"

/** Changes which photo the session has, and answers the one it had. */
export class ReplaceChampionPhoto {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly photos: ChampionPhotoReader,
    private readonly writer: ChampionPhotoWriter
  ) {}

  execute(ref: SessionRef, key: string | null): Promise<string | null> {
    return this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      requireClosed(session)
      // After the lock: another change may have just finished.
      const previousKey = await this.photos.findPhotoKey(ref)
      if (previousKey !== key) await this.writer.savePhotoKey(ref, key)
      return previousKey
    })
  }

  /** With the lock, which waits for a change whose answer was lost on the way. */
  isCurrent(ref: SessionRef, key: string): Promise<boolean> {
    return this.transactions.run(async () => {
      await this.sessions.lock(ref)
      return (await this.photos.findPhotoKey(ref)) === key
    })
  }
}
