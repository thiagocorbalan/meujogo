import { AsyncLocalStorage } from "node:async_hooks"
import type {
  GroupFlag,
  GroupFlagReader,
} from "../application/ports/group-flag-reader.js"

type ReadsByGroup = Map<string, Promise<readonly GroupFlag[]>>

/** Reads each group once per request, so that a change is seen by the next one. */
export class RequestCachedGroupFlags implements GroupFlagReader {
  private readonly requests = new AsyncLocalStorage<ReadsByGroup>()

  constructor(private readonly flags: GroupFlagReader) {}

  runRequest(work: () => void): void {
    this.requests.run(new Map(), work)
  }

  listFor(groupId: string): Promise<readonly GroupFlag[]> {
    const reads = this.requests.getStore()
    const known = reads?.get(groupId)
    if (known) return known
    const read = this.flags.listFor(groupId)
    reads?.set(groupId, read)
    return read
  }
}
