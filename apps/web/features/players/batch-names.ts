import { createPlayersBatchRequestSchema, MAX_PLAYER_NAME } from "@meujogo/shared"

const EXCERPT_LENGTH = 24
// The same characters that the contract takes as nothing to show.
const VISIBLE_CHARACTER = /[^\p{White_Space}\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u

type BatchReading = {
  /** One name per filled line. With an error, they are only for the preview, and a longer one comes cut. */
  names: string[]
  error: string | null
}

export function readBatch(text: string): BatchReading {
  const lines = text.split("\n")
  const parsed = createPlayersBatchRequestSchema.safeParse({ names: lines })
  if (parsed.success) return { names: parsed.data.names, error: null }

  const longLines = parsed.error.issues.flatMap(({ path }) => (typeof path[1] === "number" ? [path[1]] : []))
  if (longLines.length === 0) return { names: [], error: parsed.error.issues[0].message }

  const cutLines = [...lines]
  for (const index of longLines) cutLines[index] = startOf(lines[index], MAX_PLAYER_NAME)
  const preview = createPlayersBatchRequestSchema.safeParse({ names: cutLines })
  return {
    names: preview.success ? preview.data.names : [],
    error: `O nome “${startOf(lines[longLines[0]], EXCERPT_LENGTH)}…” tem mais de ${String(MAX_PLAYER_NAME)} caracteres.`,
  }
}

/** From the first visible character on. A code point takes at most two units, so a huge text is not split whole. */
function startOf(text: string, length: number): string {
  const start = Math.max(text.search(VISIBLE_CHARACTER), 0)
  return Array.from(text.slice(start, start + length * 2))
    .slice(0, length)
    .join("")
    .trimEnd()
}
