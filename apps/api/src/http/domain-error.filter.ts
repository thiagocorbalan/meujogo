import { Catch, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common"
import type { JsonResponse } from "../http-error.js"
import { DomainError } from "../kernel/domain-error.js"
import {
  toDomainErrorResponse,
  type DomainErrorResponses,
} from "./domain-error-response.js"

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter<DomainError> {
  constructor(private readonly responses: DomainErrorResponses = {}) {}

  catch(error: DomainError, host: ArgumentsHost): void {
    const { status, body } = toDomainErrorResponse(error, this.responses)
    host.switchToHttp().getResponse<JsonResponse>().status(status).json(body)
  }
}
