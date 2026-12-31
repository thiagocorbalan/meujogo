import * as React from "react"
import Cropper, { type Point } from "react-easy-crop"
import "react-easy-crop/react-easy-crop.css"
import { Button } from "@meujogo/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meujogo/ui/components/ui/dialog"
import { FieldLabel } from "@meujogo/ui/components/ui/field"
import type { CropArea } from "@meujogo/ui/lib/crop-image"

const CENTER: Point = { x: 0, y: 0 }
const MAX_ZOOM = 4
const KEYBOARD_STEP = 10

type ImageCropDialogProps = {
  title: string
  /** Endereço da imagem a recortar. Continua valendo enquanto o diálogo se fecha. */
  url: string | null
  open: boolean
  onCancel: () => void
  onConfirm: (area: CropArea) => void
  finalFocus?: React.RefObject<HTMLElement | null>
}

/** Enquadra uma imagem num quadrado, com o dedo, o mouse ou o teclado. */
function ImageCropDialog({ title, url, open, onCancel, onConfirm, finalFocus }: ImageCropDialogProps) {
  return (
    // Um arraste que termina fora do diálogo não pode fechá-lo.
    <Dialog open={open} onOpenChange={(isOpen) => (isOpen ? undefined : onCancel())} disablePointerDismissal>
      <DialogContent showCloseButton={false} finalFocus={finalFocus} className="max-h-[calc(100dvh-1rem)] auto-rows-max overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Arraste para posicionar e aproxime se precisar.</DialogDescription>
        </DialogHeader>
        {url ? <CropForm key={url} url={url} onCancel={onCancel} onConfirm={onConfirm} /> : null}
      </DialogContent>
    </Dialog>
  )
}

type CropFormProps = { url: string } & Pick<ImageCropDialogProps, "onCancel" | "onConfirm">

function CropForm({ url, onCancel, onConfirm }: CropFormProps) {
  const id = React.useId()
  const [position, setPosition] = React.useState(CENTER)
  const [zoom, setZoom] = React.useState(1)
  const [area, setArea] = React.useState<CropArea | null>(null)

  return (
    <>
      <div className="relative mx-auto aspect-square w-full max-w-[max(10rem,50dvh)] overflow-hidden rounded-xl bg-white">
        <Cropper
          // A Content Security Policy refuses the `<style>` that it would add: the file is imported instead.
          disableAutomaticStylesInjection
          image={url}
          aspect={1}
          objectFit="cover"
          crop={position}
          zoom={zoom}
          maxZoom={MAX_ZOOM}
          keyboardStep={KEYBOARD_STEP}
          onCropChange={setPosition}
          onZoomChange={setZoom}
          onCropAreaChange={(_percentages, pixels) => setArea(pixels)}
          classes={{
            cropAreaClassName:
              "rounded-xl focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-ring focus-visible:outline-solid",
          }}
          cropperProps={{
            // Com outro papel, o leitor de tela ficaria com as setas.
            role: "application",
            "aria-label": "Posição da imagem. Use as setas para mover.",
          }}
        />
      </div>
      <div className="flex items-center gap-3">
        <FieldLabel htmlFor={id}>Aproximar</FieldLabel>
        <input
          id={id}
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.1}
          value={zoom}
          onChange={(event) => setZoom(event.target.valueAsNumber)}
          className="h-11 min-w-0 flex-1 cursor-pointer rounded-full px-1 accent-ink outline-none focus-visible:ring-3 focus-visible:ring-ring"
        />
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button disabled={!area} onClick={() => (area ? onConfirm(area) : undefined)}>
          Usar imagem
        </Button>
      </DialogFooter>
    </>
  )
}

export { ImageCropDialog }
export type { ImageCropDialogProps }
