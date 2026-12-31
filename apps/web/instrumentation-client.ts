// First, so that it comes before any schema that the other imports may bring.
import "./lib/zod-without-eval"
import { announceTraversals } from "./features/navigation/traversal"

announceTraversals()
