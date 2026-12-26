import type { BetterAuthOptions } from "better-auth"

type AuthLogger = NonNullable<BetterAuthOptions["logger"]>
type AuthLogLevel = Parameters<NonNullable<AuthLogger["log"]>>[0]

export interface LogSink {
  debug(line: string): void
  log(line: string): void
  warn(line: string): void
  error(line: string): void
}

const SINK_LEVEL: Record<AuthLogLevel, keyof LogSink> = {
  debug: "debug",
  info: "log",
  warn: "warn",
  error: "error",
}

// Query errors carry the SQL params (session tokens, emails), so only error names are kept.
export function createRedactingLogger(sink: LogSink): AuthLogger {
  return {
    log(level, message, ...args: unknown[]) {
      sink[SINK_LEVEL[level]](withErrorNames(message, args))
    },
  }
}

function withErrorNames(message: string, args: unknown[]): string {
  const names = args
    .filter((arg): arg is Error => arg instanceof Error)
    .map((error) => error.name)
  return names.length > 0 ? `${message} (${names.join(", ")})` : message
}
