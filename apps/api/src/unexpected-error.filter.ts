import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
} from "@nestjs/common"
import { BaseExceptionFilter } from "@nestjs/core"
import type { ApiError } from "@meujogo/shared"

interface JsonResponse {
  status(code: number): { json(body: unknown): void }
}

const INTERNAL_ERROR: ApiError = {
  code: "internal_error",
  message: "Algo deu errado do nosso lado. Tente de novo em instantes.",
}

@Catch()
export class UnexpectedErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger("UnexpectedError")

  catch(error: unknown, host: ArgumentsHost): void {
    if (error instanceof HttpException) return super.catch(error, host)
    this.logger.error(error instanceof Error ? error.stack : String(error))
    host
      .switchToHttp()
      .getResponse<JsonResponse>()
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json(INTERNAL_ERROR)
  }
}
