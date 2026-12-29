import * as React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GroupCrest } from "./group-crest.tsx"
import { InviteCard, LoginBackground, LoginButton, LoginCodeInput, LoginError, LoginField } from "./login.tsx"

afterEach(cleanup)

describe("LoginBackground", () => {
  it("keeps the dark tokens inside it in both themes", () => {
    render(<LoginBackground data-testid="background">conteúdo</LoginBackground>)

    expect(screen.getByTestId("background").classList.contains("dark")).toBe(true)
  })
})

describe("InviteCard", () => {
  it("says which group invites, with its crest", () => {
    render(<InviteCard crest={<GroupCrest name="Racha do Bolinha" />} group="Racha do Bolinha" />)

    const card = document.querySelector('[data-slot="invite-card"]')
    expect(card?.textContent).toBe("RBVocê recebeu um convite para oRacha do Bolinha")
    expect(card?.querySelector('[data-slot="group-crest"]')).not.toBeNull()
  })
})

describe("LoginButton", () => {
  it("calls onClick when it is free", () => {
    const onClick = vi.fn()
    render(<LoginButton onClick={onClick}>Receber código</LoginButton>)

    fireEvent.click(screen.getByRole("button", { name: "Receber código" }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it("keeps its accessible name, says it is busy and ignores clicks while loading", () => {
    const onClick = vi.fn()
    render(
      <LoginButton loading onClick={onClick}>
        Receber código
      </LoginButton>
    )

    const button = screen.getByRole("button", { name: "Receber código" })
    fireEvent.click(button)

    expect(button.getAttribute("aria-busy")).toBe("true")
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(button.querySelector('[data-slot="spinner"]')).not.toBeNull()
    expect(onClick).not.toHaveBeenCalled()
  })

  it("keeps the keyboard focus when it starts loading", () => {
    const { rerender } = render(<LoginButton>Receber código</LoginButton>)
    const button = screen.getByRole("button", { name: "Receber código" })
    button.focus()

    rerender(<LoginButton loading>Receber código</LoginButton>)

    expect(document.activeElement).toBe(button)
  })

  it("submits the form it belongs to when type is submit", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <LoginButton type="submit">Receber código</LoginButton>
      </form>
    )

    fireEvent.click(screen.getByRole("button", { name: "Receber código" }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe("LoginField", () => {
  it("names the input with its label", () => {
    render(<LoginField label="E-mail" type="email" placeholder="voce@email.com" />)

    const input = screen.getByRole("textbox", { name: "E-mail" })
    expect(input.getAttribute("placeholder")).toBe("voce@email.com")
    expect(input.getAttribute("aria-invalid")).toBeNull()
    expect(input.getAttribute("aria-describedby")).toBeNull()
  })

  it("links the error message to the input", () => {
    render(<LoginField label="E-mail" error="Esse e-mail não parece certo. Confere?" />)

    const input = screen.getByRole("textbox", { name: "E-mail" })
    const error = screen.getByRole("alert")
    expect(input.getAttribute("aria-invalid")).toBe("true")
    expect(input.getAttribute("aria-describedby")).toBe(error.id)
    expect(error.textContent).toBe("Esse e-mail não parece certo. Confere?")
  })
})

describe("LoginError", () => {
  it("announces the message in the error ink", () => {
    render(<LoginError>Sem conexão. Tenta de novo em instantes.</LoginError>)

    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(alert.className).toContain("text-error-ink")
  })
})

function ControlledCode({ onComplete }: { onComplete: (code: string) => void }) {
  const [value, setValue] = React.useState("")
  return <LoginCodeInput value={value} onChange={setValue} onComplete={onComplete} />
}

describe("LoginCodeInput", () => {
  it("is one numeric field with one name and the one-time-code autofill", () => {
    render(<ControlledCode onComplete={() => {}} />)

    const input = screen.getByRole("textbox", { name: "Código de 6 dígitos" })
    expect(input.getAttribute("inputmode")).toBe("numeric")
    expect(input.getAttribute("autocomplete")).toBe("one-time-code")
  })

  it.each(["123 456", "123-456", " 123456\n"])("accepts the pasted code %j", (pasted) => {
    const onComplete = vi.fn()
    render(<ControlledCode onComplete={onComplete} />)

    fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { getData: () => pasted } })

    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledWith("123456")
  })

  it("refuses letters", () => {
    render(<ControlledCode onComplete={() => {}} />)
    const input = screen.getByRole<HTMLInputElement>("textbox")

    fireEvent.change(input, { target: { value: "12a" } })

    expect(input.value).toBe("")
  })

  it("links the error message and marks the field as invalid", () => {
    render(<LoginCodeInput value="" onChange={() => {}} error="Código errado. Confere e digita de novo." />)

    const input = screen.getByRole("textbox")
    expect(input.getAttribute("aria-invalid")).toBe("true")
    expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
  })

  it("locks the field when disabled", () => {
    render(<LoginCodeInput value="123456" onChange={() => {}} disabled />)

    expect(screen.getByRole<HTMLInputElement>("textbox").disabled).toBe(true)
  })
})
