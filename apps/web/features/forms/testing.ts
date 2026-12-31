import { onTestFinished } from "vitest"

/** From here, what closes stays on its way out until the function is called. */
export function leaveSlowly(): () => void {
  let finish = () => {}
  const finished = new Promise<void>((resolve) => (finish = resolve))
  Element.prototype.getAnimations = () => [{ finished } as unknown as Animation]
  onTestFinished(() => void Reflect.deleteProperty(Element.prototype, "getAnimations"))
  return () => finish()
}
