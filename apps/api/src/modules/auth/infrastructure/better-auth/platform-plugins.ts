import { createAccessControl } from "better-auth/plugins/access"
import { admin } from "better-auth/plugins/admin"
import { defaultStatements } from "better-auth/plugins/admin/access"
import { twoFactor } from "better-auth/plugins/two-factor"
import type { PlatformRole } from "../../../../kernel/platform-role.js"

export const CLOSED_ADMIN_PATHS = [
  "/admin/set-role",
  "/admin/get-user",
  "/admin/create-user",
  "/admin/update-user",
  "/admin/list-users",
  "/admin/list-user-sessions",
  "/admin/unban-user",
  "/admin/ban-user",
  "/admin/impersonate-user",
  "/admin/stop-impersonating",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/has-permission",
]

export const CLOSED_TWO_FACTOR_PATHS = [
  "/two-factor/get-totp-uri",
  "/two-factor/disable",
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
  "/two-factor/verify-backup-code",
  "/two-factor/generate-backup-codes",
]

const accessControl = createAccessControl(defaultStatements)
const withoutPermissions = accessControl.newRole({ user: [], session: [] })

const ROLES = {
  user: withoutPermissions,
  superadmin: withoutPermissions,
} satisfies Record<PlatformRole, unknown>

export function platformRolePlugin() {
  return admin({
    ac: accessControl,
    roles: ROLES,
    defaultRole: "user" satisfies PlatformRole,
    adminRoles: ["superadmin" satisfies PlatformRole],
  })
}

// The accounts have no password, so the plugin must not ask for one.
export function totpPlugin(issuer: string) {
  const plugin = twoFactor({ issuer, allowPasswordless: true })
  return { ...plugin, schema: withOneRowPerAccount(plugin.schema) }
}

type TwoFactorSchema = ReturnType<typeof twoFactor>["schema"]

// Better Auth only indexes the account, which would let it hold two authenticators.
function withOneRowPerAccount(schema: TwoFactorSchema) {
  const { fields } = schema.twoFactor
  return {
    ...schema,
    twoFactor: {
      ...schema.twoFactor,
      fields: { ...fields, userId: { ...fields.userId, unique: true } },
    },
  }
}
