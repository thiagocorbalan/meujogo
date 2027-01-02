import { expect, test } from "vitest"
import { SESSION_OVER_TEXT } from "../../lib/api-client"
import { connectionView, NEEDS_INTERNET, NEEDS_INTERNET_TO_CORRECT, type ConnectionFacts } from "./connection-view"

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

test("only another message of the band is another one, and not another count in it", () => {
  const held = (count: number) => facts({ outbox: { count, state: "held" } })
  const sending = (count: number) => facts({ outbox: { count, state: "resumed" } })
  const messages = [
    facts({}),
    facts({ live: "reconnecting" }),
    facts({ live: "offline" }),
    facts({ live: "offline", canMark: false }),
    held(1),
    sending(1),
  ].map((one) => connectionView(one).bandMessage)

  expect(new Set(messages).size).toBe(messages.length)
  expect(connectionView(held(2)).bandMessage).toBe(connectionView(held(1)).bandMessage)
  expect(connectionView(sending(2)).bandMessage).toBe(connectionView(sending(1)).bandMessage)
})

test.each<[string, Partial<ConnectionFacts>, string | undefined]>([
  ["connected", {}, undefined],
  ["reconnecting", { live: "reconnecting" }, undefined],
  ["offline", { live: "offline" }, NEEDS_INTERNET_TO_CORRECT],
  ["with one held, whatever the channel says", { outbox: { count: 1, state: "held" } }, NEEDS_INTERNET_TO_CORRECT],
  ["offline still, with one that was held on its way", { live: "offline", outbox: { count: 1, state: "resumed" } }, NEEDS_INTERNET_TO_CORRECT],
  ["connected, with one on its way for a while", { outbox: { count: 1, state: "flowing" }, isLate: true }, undefined],
  ["waiting for the sign-in", { outbox: { count: 1, state: "signed_out" } }, SESSION_OVER_TEXT],
])("correcting an event, %s", (_, fields, block) => {
  expect(connectionView(facts(fields)).correctingBlock).toBe(block)
})
