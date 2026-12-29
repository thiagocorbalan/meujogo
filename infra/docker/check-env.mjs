import { validateEnv } from "../../apps/api/src/config/env.ts"

// EX_CONFIG of sysexits.h: tells this failure apart from any other of the API.
const INVALID_CONFIGURATION = 78

try {
  validateEnv(process.env)
} catch (error) {
  const names = error.message.match(
    /^Invalid environment variables: (.+)$/
  )?.[1]
  if (!names) throw error
  console.error(`Valor faltando ou inválido: ${names}`)
  process.exitCode = INVALID_CONFIGURATION
}
