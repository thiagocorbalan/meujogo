import * as React from "react"

export type ImageSource = string | File

/** Ref de um `<img>` que mostra um endereço ou um arquivo ainda não enviado, e solta o arquivo quando ele sai. */
export function useImageSource(source: ImageSource) {
  return React.useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return
      if (typeof source === "string") {
        image.src = source
        return
      }
      const url = URL.createObjectURL(source)
      image.src = url
      return () => URL.revokeObjectURL(url)
    },
    [source]
  )
}
