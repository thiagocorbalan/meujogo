import { config } from "zod"

// Zod tests whether `eval` works when an object schema is created. The Content Security Policy refuses the test, and
// the refusal is reported even though Zod recovers from it.
config({ jitless: true })
