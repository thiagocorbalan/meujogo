import { describe, expect, it } from "vitest"
import { createRedactingLogger, type LogSink } from "./redacting-logger.js"

class DrizzleQueryError extends Error {
  constructor(
    readonly query: string,
    readonly params: unknown[],
    override readonly cause: Error
  ) {
    super(`Failed query: ${query}\nparams: ${params.join(",")}`)
    this.name = "DrizzleQueryError"
  }
}

function recordingSink() {
  const lines: { level: string; line: string }[] = []
  const record = (level: string) => (line: string) =>
    lines.push({ level, line })
  const sink: LogSink = {
    debug: record("debug"),
    log: record("log"),
    warn: record("warn"),
    error: record("error"),
  }
  return { sink, lines }
}

const TOKEN = "5lY7i5It58CD9gHAmW5Q4m0cSX4QAra8"

describe("createRedactingLogger", () => {
  it("keeps the level, the message and the error name only", () => {
    const { sink, lines } = recordingSink()
    const error = new DrizzleQueryError(
      'select * from "session" where "token" = $1',
      [TOKEN],
      new Error(`connect ECONNREFUSED; token ${TOKEN}`)
    )

    createRedactingLogger(sink).log?.("error", "Failed to get session", error)

    expect(lines).toEqual([
      { level: "error", line: "Failed to get session (DrizzleQueryError)" },
    ])
    expect(JSON.stringify(lines)).not.toContain(TOKEN)
  })

  it("drops arguments that are not errors", () => {
    const { sink, lines } = recordingSink()

    createRedactingLogger(sink).log?.("warn", "Rate limit", {
      email: "thiago@example.com",
    })

    expect(lines).toEqual([{ level: "warn", line: "Rate limit" }])
  })

  it.each([
    ["debug", "debug"],
    ["info", "log"],
    ["warn", "warn"],
    ["error", "error"],
  ] as const)("writes %s to the %s sink", (level, sinkLevel) => {
    const { sink, lines } = recordingSink()

    createRedactingLogger(sink).log?.(level, "x")

    expect(lines[0]?.level).toBe(sinkLevel)
  })
})
