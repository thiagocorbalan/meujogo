export const PLATFORM_ROLES = ["user", "superadmin"] as const

export type PlatformRole = (typeof PLATFORM_ROLES)[number]

export function toPlatformRole(value: string | null | undefined): PlatformRole {
  return value === "superadmin" ? "superadmin" : "user"
}
