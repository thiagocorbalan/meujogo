import type { PipeTransform } from "@nestjs/common"
import { featureFlagKeySchema } from "@meujogo/shared"
import { NotFoundError } from "../../../kernel/domain-error.js"

/** A key that could not be created is a key that does not exist. */
export class FlagKeyParamPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const result = featureFlagKeySchema.safeParse(value)
    if (!result.success) throw new NotFoundError()
    return result.data
  }
}
