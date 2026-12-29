/** Um quadrado da imagem, em pixels dela, já com a rotação da câmera aplicada. */
export type CropArea = { x: number; y: number; width: number; height: number }

export type OpenedImage = {
  image: HTMLImageElement
  url: string
  /** Solta o arquivo. */
  close: () => void
}

/** O lado que o servidor guarda: mais que isso só pesaria no envio. */
const MAX_SIDE = 512
const QUALITY = 0.9

/** Falha quando o navegador não abre o arquivo, seja qual for o tipo que ele diz ter. */
export async function openImage(file: File): Promise<OpenedImage> {
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    if (image.naturalWidth === 0 || image.naturalHeight === 0) throw new Error("The image has no size")
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
  return { image, url, close: () => URL.revokeObjectURL(url) }
}

/** O recorte num arquivo novo, em WebP ou, onde o navegador não o gera, em PNG: os dois guardam a transparência. */
export async function cropImage(image: HTMLImageElement, area: CropArea, name: string): Promise<File> {
  const side = Math.max(1, Math.min(area.width, area.height, MAX_SIDE))
  const canvas = document.createElement("canvas")
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext("2d")
  if (!context) throw new Error("The browser gave no canvas")
  context.imageSmoothingQuality = "high"
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, side, side)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY))
  if (!blob) throw new Error("The canvas gave no image")
  return new File([blob], `${name}.${blob.type.replace("image/", "")}`, { type: blob.type })
}
