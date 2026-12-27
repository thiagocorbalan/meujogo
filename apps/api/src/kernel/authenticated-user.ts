import type { PlatformRole } from "./platform-role.js"

export interface AuthenticatedUser {
  readonly id: string
  readonly name: string | null
  readonly email: string
  readonly image: string | null
  readonly platformRole: PlatformRole
  readonly twoFactorEnabled: boolean
}
