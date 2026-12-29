import type { AssignableRole, Member } from "@meujogo/shared"
import { ROLE_LABELS } from "../group-shell/roles"
import { displayName, POSITION_LABELS } from "../players/player-names"
import type { JoinRequest } from "./join-request-queries"

/** An account name has no maximum, and a whole one could fill the dialog. */
const MAX_NAME_IN_SENTENCE = 60

export function memberName(member: Member): string {
  return knownName(member) ?? "Sem nome"
}

export function hasName(member: Member): boolean {
  return knownName(member) !== null
}

export function playerLine({ player }: Member): string {
  return player ? `Jogador: ${displayName(player)}` : "Sem jogador vinculado"
}

export function removalQuestion(member: Member) {
  return {
    title: `Remover ${nameInSentence(member) ?? "essa pessoa"} do grupo?`,
    description: "A pessoa perde o acesso. O jogador e o histórico ficam.",
  }
}

/** Whether who is removed can come back by the link; `undefined` when the approval is not known. */
export function returnText(requiresApproval: boolean | undefined): string | null {
  if (requiresApproval === undefined) {
    return "Se a aprovação estiver desligada, ela pode voltar pelo link do convite. Para evitar, gere um link novo."
  }
  return requiresApproval
    ? null
    : 'Com a aprovação desligada, ela pode voltar pelo link do convite. Para evitar, gere um link novo ou ligue "Aprovar quem entra".'
}

export function unlinkQuestion(member: Member) {
  const player = member.player ? ` do jogador ${displayName(member.player)}` : ""
  return {
    title: `Desvincular a conta de ${nameInSentence(member) ?? "Sem nome"}${player}?`,
    description: "A conta continua no grupo, sem jogador.",
  }
}

export function transferQuestion(member: Member, groupName: string) {
  const name = nameInSentence(member)
  return {
    title: `Passar o grupo para ${name ?? "essa pessoa"}?`,
    description: name
      ? `${name} passa a ter a posse do ${groupName}, e você fica como admin. Só essa pessoa pode devolver.`
      : `Essa pessoa passa a ter a posse do ${groupName}, e você fica como admin. Só ela pode devolver.`,
  }
}

export function roleChangedText(member: Member, role: AssignableRole): string {
  const name = nameInSentence(member)
  return `${name ? `Papel de ${name}` : "O papel"} mudou para ${ROLE_LABELS[role].toLowerCase()}.`
}

export function removedText(member: Member): string {
  return `${nameInSentence(member) ?? "Essa pessoa"} saiu do grupo.`
}

export function unlinkedText(member: Member): string {
  return `Conta de ${nameInSentence(member) ?? "Sem nome"} desvinculada.`
}

export function transferredText(member: Member): string {
  return `O grupo passou para ${nameInSentence(member) ?? "a pessoa que você escolheu"}.`
}

export function goneText(member: Member): string {
  return `${nameInSentence(member) ?? "Essa pessoa"} não está mais no grupo.`
}

export function requesterName(request: JoinRequest): string {
  return knownRequester(request) ?? "Sem nome"
}

export function requestDetail({ choice }: JoinRequest): string {
  return choice.kind === "existing"
    ? `Jogador: ${displayName(choice.player)}`
    : `Sou novo · ${POSITION_LABELS[choice.position]}`
}

export function declineQuestion(request: JoinRequest) {
  const name = shortName(knownRequester(request))
  return {
    title: name ? `Recusar o pedido de ${name}?` : "Recusar esse pedido?",
    description: "A pessoa pode pedir de novo pelo link.",
  }
}

export function answeredText(request: JoinRequest, answer: "approve" | "decline"): string {
  const name = shortName(knownRequester(request))
  if (answer === "approve") return name ? `Pedido de ${name} aprovado.` : "Pedido aprovado."
  return name ? `Pedido de ${name} recusado.` : "Pedido recusado."
}

/** Who is new enters with the name kept in the request, and not with the one the account has now. */
function knownRequester({ accountName, choice }: JoinRequest): string | null {
  return choice.kind === "new" ? choice.name : accountName
}

function knownName({ name, player }: Member): string | null {
  return name ?? player?.name ?? null
}

function nameInSentence(member: Member): string | null {
  return shortName(knownName(member))
}

function shortName(name: string | null): string | null {
  const letters = [...(name ?? "")]
  if (letters.length === 0) return null
  return letters.length > MAX_NAME_IN_SENTENCE ? `${letters.slice(0, MAX_NAME_IN_SENTENCE).join("")}…` : letters.join("")
}
