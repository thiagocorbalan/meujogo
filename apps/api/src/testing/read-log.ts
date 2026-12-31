import type { ReadSnapshot } from "../kernel/read-snapshot.js"

/** The steps of a use case that reads, in the order they were taken. */
export class ReadLog {
  readonly steps: string[] = []

  readonly snapshot: ReadSnapshot = {
    inSnapshot: async (work) => {
      this.steps.push("snapshot")
      const result = await work()
      this.steps.push("over")
      return result
    },
  }

  /** Notes the name of each method when it is called. */
  noting<Reader extends object>(reader: Reader): Reader {
    return new Proxy(reader, {
      get: (target, name) => {
        const value: unknown = Reflect.get(target, name)
        if (typeof value !== "function") return value
        return (...args: unknown[]) => {
          this.steps.push(String(name))
          return Reflect.apply(value, target, args) as unknown
        }
      },
    })
  }

  clockAt(moment: Date): () => Date {
    return () => {
      this.steps.push("now")
      return moment
    }
  }
}
