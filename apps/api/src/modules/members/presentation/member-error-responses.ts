import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  AlreadyOwnsGroupError,
  MembersBusyError,
  OnlyOwnerManagesAdminsError,
  OwnerIsProtectedError,
} from "../domain/member-errors.js"

export const MEMBER_ERROR_RESPONSES: DomainErrorResponses = {
  [new OwnerIsProtectedError().code]: {
    status: HttpStatus.CONFLICT,
    message:
      "Não dá para alterar nem remover o dono. Antes, essa pessoa precisa passar o grupo.",
  },
  [new OnlyOwnerManagesAdminsError().code]: {
    status: HttpStatus.FORBIDDEN,
    message: "Só o dono mexe em admins.",
  },
  [new AlreadyOwnsGroupError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa pessoa já é dona de outro grupo",
  },
  [new MembersBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando nos membros agora. Tenta de novo.",
  },
}
