import { config } from "zod"

// Zod compiles each object schema when it is created, and the Content Security Policy refuses that.
config({ jitless: true })
