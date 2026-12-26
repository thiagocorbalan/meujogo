import { Body, Controller, Post, type INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { DomainErrorFilter } from "./domain-error.filter.js"
import { ZodValidationPipe } from "./zod-validation.pipe.js"

const schema = z.object({
  name: z
    .string("Informe o nome.")
    .trim()
    .min(3, "Nome curto.")
    .regex(/^[a-z]*$/, "Só letras."),
  venue: z.object({ city: z.string("Informe a cidade.") }).optional(),
})

@Controller("echo")
class EchoController {
  @Post()
  echo(@Body(new ZodValidationPipe(schema)) body: z.infer<typeof schema>) {
    return body
  }
}

let app: INestApplication
let url: string

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [EchoController],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  app.useGlobalFilters(new DomainErrorFilter())
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/echo`
})

afterAll(async () => {
  await app.close()
})

async function post(body?: unknown) {
  const response = await fetch(url, {
    method: "POST",
    ...(body !== undefined && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  })
  return { status: response.status, body: await response.json() }
}

function rejection(fields: Record<string, string[]>) {
  return {
    status: 400,
    body: {
      code: "validation_failed",
      message: "Confira os campos e tente de novo.",
      details: { fields },
    },
  }
}

describe("ZodValidationPipe", () => {
  it("hands the parsed value to the controller, without unknown fields", async () => {
    expect(await post({ name: "  racha ", role: "owner" })).toEqual({
      status: 201,
      body: { name: "racha" },
    })
  })

  it("answers 400 with every error of the field", async () => {
    expect(await post({ name: "1" })).toEqual(
      rejection({ name: ["Nome curto.", "Só letras."] })
    )
  })

  it("names a nested field by its path with dots", async () => {
    expect(await post({ name: "racha", venue: {} })).toEqual(
      rejection({ "venue.city": ["Informe a cidade."] })
    )
  })

  it.each([
    ["a missing body", undefined],
    ["a list", []],
  ])("reports %s under the body key", async (_case, body) => {
    expect(await post(body)).toEqual(
      rejection({ body: ["O pedido veio com dados inválidos."] })
    )
  })
})
