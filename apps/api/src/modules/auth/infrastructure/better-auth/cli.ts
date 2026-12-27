import { drizzle } from "drizzle-orm/node-postgres"
import { DATABASE_CASING } from "../../../../db/database.js"
import * as schema from "../../../../db/schema/index.js"
import { authDatabase } from "./auth-database.js"
import { createAuth } from "./create-auth.js"

// The Better Auth CLI reads this instance only to derive the schema, so it never connects or sends email.
export const auth = createAuth({
  database: authDatabase(drizzle.mock({ schema, casing: DATABASE_CASING })),
  env: {
    NODE_ENV: "development",
    DATABASE_URL: "postgres://cli@localhost/cli",
    PORT: 5000,
    BETTER_AUTH_SECRET: "cli-placeholder-secret-cli-placeholder",
    BETTER_AUTH_URL: "http://localhost:5000",
    WEB_ORIGIN: "http://localhost:8080",
    AUTH_IP_ADDRESS_HEADERS: ["x-forwarded-for"],
    UPLOADS_DIR: "uploads",
    ADMIN_ACCESS_WINDOW_SECONDS: 900,
  },
  consumeSignInCodeQuota: { execute: async () => {} },
  deliverSignInCode: { execute: async () => {} },
  totp: {
    authorizeEnrollment: { execute: () => {} },
    consumeAttempt: { execute: async () => {} },
    acceptCode: { execute: async () => {} },
  },
  translateDomainError: (error) => ({
    status: 400,
    body: { code: error.code, message: error.message },
  }),
})
