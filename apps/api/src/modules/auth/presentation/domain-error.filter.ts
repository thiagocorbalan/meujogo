import { Catch, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common"
import { DomainError } from "../domain/auth-errors.js"
import { toDomainErrorResponse } from "./domain-error-response.js"

interface JsonResponse {
  status(code: number): { json(body: unknown): void }
}

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter<DomainError> {
  catch(error: DomainError, host: ArgumentsHost): void {
    const { status, body } = toDomainErrorResponse(error)
    host.switchToHttp().getResponse<JsonResponse>().status(status).json(body)
  }
}
