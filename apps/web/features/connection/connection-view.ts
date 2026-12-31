import type { ConnectionStatusProps } from "@meujogo/ui/components/mj/connection-status"
import type { LiveStatus } from "../live/use-session-live"
import type { Outbox } from "./outboxes"

export const NEEDS_INTERNET = "Precisa de internet para encerrar."

const OFFLINE_OPERATOR = "Sem conexão. Pode marcar: os lances vão quando a internet voltar."
const OFFLINE_SPECTATOR = "Sem conexão. O placar volta quando a internet voltar."

export type ConnectionFacts = {
  live: LiveStatus
  outbox: Outbox
  /** What was marked is on its way for longer than a connection usually takes. */
  isLate: boolean
  isOperator: boolean
}

export type ConnectionView = {
  band: ConnectionStatusProps
  /** Why nothing that ends the match or the session can be asked now. */
  closingBlock: string | undefined
}

export function connectionView(facts: ConnectionFacts): ConnectionView {
  const { count, state } = facts.outbox
  const band = bandOf(facts)
  const isWaiting = count > 0 && (state !== "flowing" || facts.isLate)
  return { band, closingBlock: isWaiting || band.kind === "offline" ? NEEDS_INTERNET : undefined }
}

function bandOf({ live, outbox: { count, state }, isLate, isOperator }: ConnectionFacts): ConnectionStatusProps {
  const isOffline = live === "offline"
  if (count > 0) {
    if (state === "signed_out") return {}
    if (state === "held" || (state === "flowing" && isOffline)) return { kind: "offline", children: heldText(count) }
    if (state === "resumed" || isLate) return { kind: "sending", children: `Enviando ${commandsText(count)}…` }
  }
  if (isOffline) return { kind: "offline", children: isOperator ? OFFLINE_OPERATOR : OFFLINE_SPECTATOR }
  return live === "reconnecting" ? { kind: "reconnecting", children: "Reconectando…" } : {}
}

function commandsText(count: number): string {
  return `${String(count)} ${count === 1 ? "lance" : "lances"}`
}

/** "2 lances para enviar" */
export function toSendText(count: number): string {
  return `${commandsText(count)} para enviar`
}

export function heldText(count: number): string {
  return `Sem conexão · ${toSendText(count)}`
}
