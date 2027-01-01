import { render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { WorkerRegistration } from "./worker-registration"

const register = vi.fn<ServiceWorkerContainer["register"]>()
const getRegistration = vi.fn<ServiceWorkerContainer["getRegistration"]>()
const deleteCache = vi.fn(() => Promise.resolve(true))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const settle = () => new Promise((resolve) => setTimeout(resolve))

function open({ shell, serviceWorker = { register, getRegistration } }: { shell?: string; serviceWorker?: object | null }) {
  vi.stubEnv("OFFLINE_SHELL", shell)
  vi.stubGlobal("caches", { keys: () => Promise.resolve(["mj-shell-1", "someone-else"]), delete: deleteCache })
  vi.stubGlobal("navigator", serviceWorker ? { serviceWorker } : {})
  return render(<WorkerRegistration />).container
}

it("registers the worker, and looks for its script again when an older one is still there", async () => {
  const update = vi.fn(() => Promise.resolve())
  register.mockResolvedValue({ update } as unknown as ServiceWorkerRegistration)
  open({ shell: "on" })
  await settle()

  expect(register).toHaveBeenCalledExactlyOnceWith("/sw.js", { updateViaCache: "none" })
  expect(update).toHaveBeenCalledOnce()
})

it.each([undefined, "off", "true"])("registers nothing with the shell %s", (shell) => {
  open({ shell })

  expect(register).not.toHaveBeenCalled()
})

it("with the shell off, removes a worker that stayed and what it kept", async () => {
  const unregister = vi.fn(() => Promise.resolve(true))
  getRegistration.mockResolvedValue({ unregister } as unknown as ServiceWorkerRegistration)
  open({ shell: "off" })
  await settle()

  expect(deleteCache).toHaveBeenCalledExactlyOnceWith("mj-shell-1")
  expect(unregister).toHaveBeenCalledOnce()
})

it("goes on when the browser refuses the worker", async () => {
  const unhandled = vi.fn()
  process.once("unhandledRejection", unhandled)
  register.mockRejectedValue(new Error("refused"))
  const page = open({ shell: "on" })
  await settle()
  process.off("unhandledRejection", unhandled)

  expect(page.innerHTML).toBe("")
  expect(unhandled).not.toHaveBeenCalled()
})

it("goes on in a browser without workers", () => {
  expect(open({ shell: "on", serviceWorker: null }).innerHTML).toBe("")
})
