import * as React from "react"
import { GroupCrest, type GroupCrestProps } from "@meujogo/ui/components/mj/group-crest"
import { ImageCropDialog } from "@meujogo/ui/components/mj/image-crop-dialog"
import { ImageUpload, REFUSED_IMAGE_TEXT, type ImageUploadProps } from "@meujogo/ui/components/mj/image-upload"
import { Button } from "@meujogo/ui/components/ui/button"
import { cropImage, openImage, type CropArea, type OpenedImage } from "@meujogo/ui/lib/crop-image"

type EmblemUploadProps = Pick<ImageUploadProps, "label" | "currentUrl" | "file" | "onFileChange" | "error" | "disabled"> &
  Pick<GroupCrestProps, "name" | "color" | "initialsColor"> & {
    /** Tira o emblema salvo ou o recém-escolhido. Sem ela, só dá para trocar. */
    onRemove?: () => void
  }

/** Escolha do emblema com recorte quadrado. Só o recorte confirmado troca o arquivo. */
function EmblemUpload({
  name,
  color,
  initialsColor,
  currentUrl,
  file,
  onFileChange,
  onRemove,
  error,
  disabled,
  ...props
}: EmblemUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [picture, setPicture] = React.useState<OpenedImage | null>(null)
  const [isCropping, setIsCropping] = React.useState(false)
  const [wasRefused, setWasRefused] = React.useState(false)
  const lastChoice = React.useRef(0)
  const isBusy = React.useRef(false)

  React.useEffect(() => () => picture?.close(), [picture])
  // Uma imagem que ainda abre quando a tela sai não tem mais onde aparecer.
  React.useEffect(() => () => void (lastChoice.current += 1), [])

  async function choose(chosen: File) {
    const choice = (lastChoice.current += 1)
    setWasRefused(false)
    const opened = await openImage(chosen).catch(() => null)
    if (choice !== lastChoice.current) {
      opened?.close()
      return
    }
    if (!opened) {
      setWasRefused(true)
      return
    }
    isBusy.current = false
    setPicture(opened)
    setIsCropping(true)
  }

  function cancel() {
    lastChoice.current += 1
    setIsCropping(false)
  }

  async function confirm(area: CropArea) {
    if (!picture || isBusy.current) return
    isBusy.current = true
    const choice = lastChoice.current
    const cropped = await cropImage(picture.image, area, "emblema").catch(() => null)
    if (choice !== lastChoice.current) return
    setIsCropping(false)
    setWasRefused(!cropped)
    if (cropped) onFileChange(cropped)
  }

  function remove() {
    lastChoice.current += 1
    setWasRefused(false)
    onRemove?.()
    // O botão some com o emblema, e o foco iria junto.
    inputRef.current?.focus()
  }

  return (
    <>
      <ImageUpload
        {...props}
        ref={inputRef}
        currentUrl={currentUrl}
        file={file}
        onFileChange={(chosen) => void choose(chosen)}
        preview={
          <GroupCrest name={name} emblem={file ?? currentUrl} color={color} initialsColor={initialsColor} size={80} />
        }
        action={
          onRemove && (file ?? currentUrl) ? (
            <Button variant="ghost" size="sm" disabled={disabled} onClick={remove}>
              Tirar emblema
            </Button>
          ) : null
        }
        disabled={disabled}
        error={wasRefused ? REFUSED_IMAGE_TEXT : error}
      />
      <ImageCropDialog
        title="Enquadrar o emblema"
        url={picture?.url ?? null}
        open={isCropping}
        onCancel={cancel}
        onConfirm={(area) => void confirm(area)}
        finalFocus={inputRef}
      />
    </>
  )
}

export { EmblemUpload }
export type { EmblemUploadProps }
