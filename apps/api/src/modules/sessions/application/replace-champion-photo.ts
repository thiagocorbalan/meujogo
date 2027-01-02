import { DomainError, NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireClosed } from "../domain/closing.js"
import type {
  ChampionPhotoReader,
  ChampionPhotoWriter,
} from "./ports/champion-photo-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SessionRef } from "./session-ref.js"

/** The connection fell, and the session could not be read again to tell which photo it has. */
export class UnknownPhotoError extends Error {}

/** Changes which photo the session has, and answers the one it had. */
export class ReplaceChampionPhoto {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly photos: ChampionPhotoReader,
    private readonly writer: ChampionPhotoWriter
  ) {}

  /** Except for `UnknownPhotoError`, an error means that nothing changed. */
  async execute(ref: SessionRef, key: string | null): Promise<string | null> {
    let previousKey: string | null = null
    try {
      await this.transactions.run(async () => {
        const session = await this.sessions.lock(ref)
        if (!session) throw new NotFoundError()
        requireClosed(session)
        // After the lock: another change may have just finished.
        previousKey = await this.photos.findPhotoKey(ref)
        if (previousKey !== key) await this.writer.savePhotoKey(ref, key)
      })
    } catch (error) {
      // A connection lost during the commit does not tell whether it happened.
      const isRefusal = error instanceof DomainError
      if (isRefusal || !(await this.isCurrent(ref, key))) throw error
    }
    return previousKey
  }

  private async isCurrent(
    ref: SessionRef,
    key: string | null
  ): Promise<boolean> {
    try {
      return await this.transactions.run(async () => {
        // It waits for the commit, which may still be in course.
        await this.sessions.lock(ref)
        return (await this.photos.findPhotoKey(ref)) === key
      })
    } catch (error) {
      throw new UnknownPhotoError("Photo not confirmed", { cause: error })
    }
  }
}
