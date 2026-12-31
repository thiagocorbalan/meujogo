import type { CommandQueue, QueuedCommand, RejectedCommand } from "../application/command-queue"

/** Goes away with the page, for what is not worth keeping or a device that cannot keep anything. */
export function createMemoryCommandQueue(): CommandQueue {
  let pending: readonly QueuedCommand[] = []
  let rejected: readonly RejectedCommand[] = []
  let count = 0

  async function settle(keys: readonly number[]): Promise<void> {
    pending = pending.filter(({ key }) => !keys.includes(key))
  }

  return {
    async append(given) {
      const queued = { ...given, key: (count += 1) }
      pending = [...pending, queued]
      return queued
    },
    read: async () => ({ pending, rejected }),
    settle,
    async reject(key, code, dependents) {
      const one = pending.find((queued) => queued.key === key)
      await settle([key, ...dependents])
      if (one) rejected = [...rejected, { ...one, code }]
    },
    async dismissRejected(keys) {
      rejected = rejected.filter(({ key }) => !keys.includes(key))
    },
    runAsOnlySender: (send) => send(),
    subscribe: () => () => {},
    close: () => {},
  }
}
