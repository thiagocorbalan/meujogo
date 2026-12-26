import { HttpStatus, type PipeTransform } from "@nestjs/common"
import type { z } from "zod"
import { apiErrorForStatus } from "../http-error.js"
import {
  ValidationFailedError,
  type FieldErrors,
} from "./validation-failed.error.js"

const WHOLE_BODY = "body"

export class ZodValidationPipe<
  Schema extends z.ZodType,
> implements PipeTransform<unknown, z.output<Schema>> {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown): z.output<Schema> {
    const result = this.schema.safeParse(value)
    if (!result.success) {
      throw new ValidationFailedError(fieldErrors(result.error.issues))
    }
    return result.data
  }
}

function fieldErrors(issues: readonly z.core.$ZodIssue[]): FieldErrors {
  const fields = new Map<string, string[]>()
  for (const issue of issues) {
    const field = issue.path.join(".") || WHOLE_BODY
    fields.set(field, [...(fields.get(field) ?? []), messageOf(issue)])
  }
  return Object.fromEntries(fields)
}

// Zod's own text for a body of the wrong type is in English and reaches the user.
function messageOf(issue: z.core.$ZodIssue): string {
  const isWrongBody = issue.path.length === 0 && issue.code === "invalid_type"
  return isWrongBody
    ? apiErrorForStatus(HttpStatus.BAD_REQUEST).message
    : issue.message
}
