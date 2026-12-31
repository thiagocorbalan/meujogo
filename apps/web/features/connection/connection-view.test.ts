import { expect, test } from "vitest"
import { SESSION_OVER_TEXT } from "../../lib/api-client"
import { connectionView, NEEDS_INTERNET, type ConnectionFacts } from "./connection-view"

const facts = (fields: Partial<ConnectionFacts>): ConnectionFacts => ({
  live: "connected",
  outbox: { count: 0, state: "flowing" },
  isLate: false,
  canMark: true,
  ...fields,
})
const viewOf = (fields: Partial<ConnectionFacts>) => {
  const { band, closingBlock } = connectionView(facts(fields))
  return [band.kind ? `${band.kind}: ${band.children}` : null, closingBlock]
}

test.each<[string, Partial<ConnectionFacts>, string | null, string | undefined]>([
  ["connected", {}, null, undefined],
  ["with the channel closed for good", { live: "closed" }, null, undefined],
  ["reconnecting", { live: "reconnecting" }, "reconnecting: Reconectando…", undefined],
  ["offline, with nothing to mark", { live: "offline", canMark: false }, "offline: Sem conexão. O placar volta quando a internet voltar.", NEEDS_INTERNET],
  ["offline, with the match to mark", { live: "offline" }, "offline: Sem conexão. Pode marcar: os lances vão quando a internet voltar.", NEEDS_INTERNET],
  ["with one held", { outbox: { count: 1, state: "held" } }, "offline: Sem conexão · 1 lance para enviar", NEEDS_INTERNET],
  ["with two held, whatever the channel says", { live: "reconnecting", outbox: { count: 2, state: "held" } }, "offline: Sem conexão · 2 lances para enviar", NEEDS_INTERNET],
  ["with two just marked and no connection", { live: "offline", outbox: { count: 2, state: "flowing" } }, "offline: Sem conexão · 2 lances para enviar", NEEDS_INTERNET],
  ["sending one that was held", { live: "offline", outbox: { count: 1, state: "resumed" } }, "sending: Enviando 1 lance…", NEEDS_INTERNET],
  ["sending two for a while", { outbox: { count: 2, state: "flowing" }, isLate: true }, "sending: Enviando 2 lances…", NEEDS_INTERNET],
  ["sending what was just marked", { outbox: { count: 1, state: "flowing" } }, null, undefined],
  ["waiting for the sign-in, which has its own notice", { outbox: { count: 1, state: "signed_out" } }, null, SESSION_OVER_TEXT],
  ["waiting for the sign-in and offline", { live: "offline", outbox: { count: 1, state: "signed_out" } }, null, SESSION_OVER_TEXT],
])("%s", (_, fields, band, closingBlock) => {
  expect(viewOf(fields)).toEqual([band, closingBlock])
})
