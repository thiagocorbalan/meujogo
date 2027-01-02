import type { ConnectionStatusProps } from "@meujogo/ui/components/mj/connection-status"
import { SESSION_OVER_TEXT } from "../../lib/api-client"
import type { LiveStatus } from "./live-status"
import type { UnsentCount } from "./outboxes"

export const NEEDS_INTERNET = "Precisa de internet para encerrar."
export const NEEDS_INTERNET_TO_CORRECT = "Precisa de internet para corrigir os lances."

const OFFLINE_MARKING = "Sem conexão. Pode marcar: os lances vão quando a internet voltar."
const OFFLINE_WATCHING = "Sem conexão. O placar volta quando a internet voltar."

export type ConnectionFacts = {
  live: LiveStatus
  outbox: UnsentCount
  /** What was marked is on its way for longer than a connection usually takes. */
  isLate: boolean
  /** There is a match on the screen for the person to mark. */
  canMark: boolean
}

type BandMessage = "reconnecting" | "sending" | "held" | "offline_marking" | "offline_watching"

export type ConnectionView = {
  band: ConnectionStatusProps
  /** What the band says, whatever the count in it: only another one can change its height, and move what is below. */
  bandMessage: BandMessage | undefined
  /** Why nothing that ends the match or the session can be asked now. */
  closingBlock: string | undefined
  /** Why no event can be corrected, deleted or added late now. */
  correctingBlock: string | undefined
}

export function connectionView(facts: ConnectionFacts): ConnectionView {
  const bandMessage = bandMessageOf(facts)
  const band = bandOf(bandMessage, facts.outbox.count)
  return { band, bandMessage, closingBlock: closingBlockOf(facts, band), correctingBlock: correctingBlockOf(facts, band) }
}

function closingBlockOf({ outbox: { count, state }, isLate }: ConnectionFacts, { kind }: ConnectionStatusProps): string | undefined {
  if (count > 0 && state === "signed_out") return SESSION_OVER_TEXT
  const isWaiting = count > 0 && (state !== "flowing" || isLate)
  return isWaiting || kind === "offline" ? NEEDS_INTERNET : undefined
}

/** What is on its way does not hold a correction, which does not wait among the commands. */
function correctingBlockOf({ live, outbox: { count, state } }: ConnectionFacts, { kind }: ConnectionStatusProps): string | undefined {
  if (count > 0 && state === "signed_out") return SESSION_OVER_TEXT
  return live === "offline" || kind === "offline" ? NEEDS_INTERNET_TO_CORRECT : undefined
}

function bandMessageOf({ live, outbox: { count, state }, isLate, canMark }: ConnectionFacts): BandMessage | undefined {
  const isOffline = live === "offline"
  if (count > 0) {
    if (state === "signed_out") return undefined
    if (state === "held" || (state === "flowing" && isOffline)) return "held"
    if (state === "resumed" || isLate) return "sending"
  }
  if (isOffline) return canMark ? "offline_marking" : "offline_watching"
  return live === "reconnecting" ? "reconnecting" : undefined
}

function bandOf(message: BandMessage | undefined, count: number): ConnectionStatusProps {
  switch (message) {
    case undefined:
      return {}
    case "reconnecting":
      return { kind: "reconnecting", children: "Reconectando…" }
    case "sending":
      return { kind: "sending", children: `Enviando ${commandsText(count)}…` }
    case "held":
      return { kind: "offline", children: heldText(count) }
    case "offline_marking":
      return { kind: "offline", children: OFFLINE_MARKING }
    case "offline_watching":
      return { kind: "offline", children: OFFLINE_WATCHING }
  }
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
