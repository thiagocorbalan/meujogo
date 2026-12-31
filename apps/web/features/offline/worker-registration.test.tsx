import { render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { WorkerRegistration } from "./worker-registration"

const register = vi.fn<ServiceWorkerContainer["register"]>()

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  register.mockReset()
})

function open({ shell, serviceWorker = { register } }: { shell?: string; serviceWorker?: object | null }) {
  vi.stubEnv("OFFLINE_SHELL", shell)
  vi.stubGlobal("navigator", serviceWorker ? { serviceWorker } : {})
  return render(<WorkerRegistration />).container
}

it("registers the worker, which the browser always asks the server for", () => {
  register.mockResolvedValue({} as ServiceWorkerRegistration)
  open({ shell: "on" })

  expect(register).toHaveBeenCalledExactlyOnceWith("/sw.js", { updateViaCache: "none" })
})

it.each([undefined, "off", "true"])("registers nothing with the shell %s", (shell) => {
  open({ shell })

  expect(register).not.toHaveBeenCalled()
})

it("goes on when the browser refuses the worker", async () => {
  const unhandled = vi.fn()
  process.once("unhandledRejection", unhandled)
  register.mockRejectedValue(new Error("refused"))
  const page = open({ shell: "on" })
  await new Promise((resolve) => setTimeout(resolve))
  process.off("unhandledRejection", unhandled)

  expect(page.innerHTML).toBe("")
  expect(unhandled).not.toHaveBeenCalled()
})

it("goes on in a browser without workers", () => {
  expect(open({ shell: "on", serviceWorker: null }).innerHTML).toBe("")
})
