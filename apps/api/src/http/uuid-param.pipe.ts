import type { PipeTransform } from "@nestjs/common"
import { z } from "zod"
import { NotFoundError } from "../kernel/domain-error.js"

const uuidSchema = z.uuid().toLowerCase()

/** An id that Postgres would refuse is an id that does not exist. */
export class UuidParamPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const result = uuidSchema.safeParse(value)
    if (!result.success) throw new NotFoundError()
    return result.data
  }
}
