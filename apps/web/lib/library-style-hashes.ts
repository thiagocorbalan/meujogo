import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

/** Sonner and `input-otp` put a `<style>` on the page before filling it. */
const EMPTY_STYLE_HASH = hashSource("")

function hashSource(text: string): string {
  return `'sha256-${createHash("sha256").update(text).digest("base64")}'`
}

/** Sonner adds its style when it loads, and takes no nonce. */
export function sonnerStyleHash(sonnerFile: string): string {
  const literal = /__insertCSS\(("(?:[^"\\]|\\.)*")\)/.exec(readFileSync(sonnerFile, "utf8"))?.[1]
  if (!literal) {
    throw new Error(`The style of Sonner was not found in ${sonnerFile}. Without its hash the browser refuses the style, and toasts lose their look.`)
  }
  return hashSource(JSON.parse(literal) as string)
}

export function libraryStyleHashes(sonnerFile: string): string {
  return `${EMPTY_STYLE_HASH} ${sonnerStyleHash(sonnerFile)}`
}
