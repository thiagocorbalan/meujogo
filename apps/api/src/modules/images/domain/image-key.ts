const RANDOM_BYTES = 16
const IMAGE_KEY_PATTERN = /^[0-9a-f]{32}\.webp$/

export function newImageKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES))
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
  return `${id.join("")}.webp`
}

export function isImageKey(value: string): boolean {
  return IMAGE_KEY_PATTERN.test(value)
}
