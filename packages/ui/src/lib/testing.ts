/** Gives jsdom the empty layout that the visual editor of the rules reads, and returns how to take it out. */
export function stubLayout(): () => void {
  const nowhere = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList
  const undo = [
    replace(Range.prototype, "getClientRects", nowhere),
    replace(Range.prototype, "getBoundingClientRect", () => new DOMRect()),
    replace(Element.prototype, "getClientRects", nowhere),
  ]
  return () => undo.forEach((restore) => restore())
}

function replace(target: object, name: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(target, name)
  Object.defineProperty(target, name, { value, configurable: true, writable: true })
  return () => {
    if (original) Object.defineProperty(target, name, original)
    else Reflect.deleteProperty(target, name)
  }
}
