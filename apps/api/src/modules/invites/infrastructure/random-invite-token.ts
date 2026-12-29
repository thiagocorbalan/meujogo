import { randomBytes } from "node:crypto"

const TOKEN_BYTES = 32

export function randomInviteToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url")
}
