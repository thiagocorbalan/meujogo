import type { Provider } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { ADMIN_AUDIT, type AdminAudit } from "../kernel/admin-audit.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../kernel/transaction-runner.js"

interface AdminFakes {
  audit?: AdminAudit
  transactions?: TransactionRunner
  ipHeaders?: readonly string[]
}

/** What `@AdminController` needs besides the guards; by default nothing is recorded. */
export function adminProviders({
  audit = { record: async () => {} },
  transactions = { run: (work) => work() },
  ipHeaders = [],
}: AdminFakes = {}): Provider[] {
  return [
    { provide: ADMIN_AUDIT, useValue: audit },
    { provide: TRANSACTION_RUNNER, useValue: transactions },
    { provide: ConfigService, useValue: { get: () => ipHeaders } },
  ]
}
