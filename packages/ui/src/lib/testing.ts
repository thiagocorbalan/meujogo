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

type StubbedImage = { width: number; height: number; isBroken?: boolean }

/**
 * Gives jsdom images that open with this size, a canvas, and a crop area of 300 px. Returns what was drawn, the
 * object URLs still held, and how to take it all out.
 */
export function stubImages({ width, height, isBroken = false }: StubbedImage) {
  const drawn: { from: number[]; side: number }[] = []
  const heldUrls = new Set<string>()
  let created = 0
  const style = document.createElement("style")
  style.textContent = ".reactEasyCrop_Container { width: 300px; height: 300px; box-sizing: border-box }"
  document.head.append(style)

  // The way `object-fit: cover` lays the image out in the square.
  const scale = 300 / Math.min(width, height)
  const image = HTMLImageElement.prototype
  const canvas = HTMLCanvasElement.prototype
  const undo = [
    replace(image, "decode", () => (isBroken ? Promise.reject(new Error("broken")) : Promise.resolve())),
    replaceGetter(image, "naturalWidth", () => width),
    replaceGetter(image, "naturalHeight", () => height),
    replaceGetter(image, "offsetWidth", () => Math.round(width * scale)),
    replaceGetter(image, "offsetHeight", () => Math.round(height * scale)),
    replace(canvas, "getContext", function (this: HTMLCanvasElement) {
      const side = this.width
      return { drawImage: (_image: unknown, ...numbers: number[]) => drawn.push({ from: numbers.slice(0, 4), side }) }
    }),
    replace(canvas, "toBlob", (done: BlobCallback, type?: string) => done(new Blob(["recorte"], { type }))),
    replace(URL, "createObjectURL", () => {
      const url = `blob:${String((created += 1))}`
      heldUrls.add(url)
      return url
    }),
    replace(URL, "revokeObjectURL", (url: string) => heldUrls.delete(url)),
  ]
  return {
    drawn,
    heldUrls,
    restore: () => {
      style.remove()
      undo.forEach((restore) => restore())
    },
  }
}

function replaceGetter(target: object, name: string, get: () => unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(target, name)
  Object.defineProperty(target, name, { get, configurable: true })
  return () => {
    if (original) Object.defineProperty(target, name, original)
    else Reflect.deleteProperty(target, name)
  }
}
