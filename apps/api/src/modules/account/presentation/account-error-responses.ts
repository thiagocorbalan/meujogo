import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import type { GroupRef } from "../domain/account-deletion.js"
import {
  AccountBusyError,
  AccountDeletionChangedError,
  AccountInGameError,
  OwnerMustTransferGroupError,
  SuperadminIsProtectedError,
} from "../domain/account-errors.js"

const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" })

function passGroupsOn(groups: readonly Pick<GroupRef, "name">[]): string {
  const names = LIST.format(groups.map(({ name }) => `o ${name}`))
  return `Passe ${names} para outra pessoa antes de excluir a conta.`
}

export const ACCOUNT_ERROR_RESPONSES: DomainErrorResponses = {
  [new OwnerMustTransferGroupError([]).code]: {
    status: HttpStatus.CONFLICT,
    message: (details) =>
      passGroupsOn((details as OwnerMustTransferGroupError["details"]).groups),
  },
  [new SuperadminIsProtectedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Esta conta não pode ser excluída por aqui.",
  },
  [new AccountDeletionChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Sua conta mudou desde que você abriu esta tela. Confere de novo.",
  },
  [new AccountInGameError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "Você está num jogo em andamento. Dá para excluir a conta quando ele acabar.",
  },
  [new AccountBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando na sua conta agora. Tenta de novo.",
  },
}
