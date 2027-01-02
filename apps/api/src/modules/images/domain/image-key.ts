const RANDOM_BYTES = 16
const IMAGE_KEY_PATTERN = /^[0-9a-f]{32}\.webp$/
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const UUID_LENGTH = 36

export function newImageKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES))
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
  return `${id.join("")}.webp`
}

export function isImageKey(value: string): boolean {
  return IMAGE_KEY_PATTERN.test(value)
}

/** The file itself says whose it is, even to a database that does not know it. */
export function newPrivateImageKey(ownerId: string): string {
  if (!UUID_PATTERN.test(ownerId)) throw new Error("The owner needs a uuid")
  return `${ownerId}.${newImageKey()}`
}

/** `null` when it is not the key of a private image. */
export function ownerOfImage(key: string): string | null {
  const ownerId = key.slice(0, UUID_LENGTH)
  const isPrivate =
    UUID_PATTERN.test(ownerId) &&
    key[UUID_LENGTH] === "." &&
    isImageKey(key.slice(UUID_LENGTH + 1))
  return isPrivate ? ownerId : null
}
