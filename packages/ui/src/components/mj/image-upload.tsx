import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { useImageSource, type ImageSource } from "@meujogo/ui/hooks/use-image-source"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@meujogo/ui/components/ui/field"

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"]
const MAX_BYTES = 5 * 1024 * 1024
const REFUSED_IMAGE_TEXT = "Só imagem, até 5 MB."

type ImageUploadProps = {
  /** O campo de arquivo, que recebe o foco. */
  ref?: React.Ref<HTMLInputElement>
  label: string
  /** Aparecem quando não há imagem ou ela não abre. */
  initials?: string
  /** Imagem já salva. */
  currentUrl?: string | null
  /** Arquivo escolhido e ainda não enviado; aparece no lugar da imagem salva. */
  file: File | null
  onFileChange: (file: File) => void
  /** No lugar da prévia comum. Uma `PhotoFrame`, ou o que a substitui, fica acima dos botões e com a largura toda. */
  preview?: React.ReactNode
  /** Ao lado da escolha, como tirar a imagem. */
  action?: React.ReactNode
  description?: React.ReactNode
  error?: React.ReactNode
  disabled?: boolean
}

/** Escolha de imagem com prévia no corte quadrado e central que o servidor faz. */
function ImageUpload({
  ref,
  label,
  initials = "",
  currentUrl,
  file,
  onFileChange,
  preview,
  action,
  description,
  error,
  disabled,
}: ImageUploadProps) {
  const id = React.useId()
  const source = file ?? currentUrl ?? null
  // A recusa vale enquanto a imagem do campo é a mesma: trocada ou tirada, não há mais o que corrigir.
  const [refusal, setRefusal] = React.useState<{ source: ImageSource | null } | null>(null)
  const shownError = refusal?.source === source ? REFUSED_IMAGE_TEXT : error
  const errorId = `${id}-error`
  const descriptionId = `${id}-description`
  const describedBy = [shownError && errorId, description && descriptionId].filter(Boolean).join(" ")

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    if (!chosen) return
    const isAccepted = isAcceptedImage(chosen)
    setRefusal(isAccepted ? null : { source })
    if (isAccepted) onFileChange(chosen)
    // Otherwise choosing the same file again would not fire a change.
    event.target.value = ""
  }

  return (
    <Field role={undefined} data-slot="image-upload" data-invalid={shownError ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-4 has-data-[slot^=photo-frame]:flex-col has-data-[slot^=photo-frame]:items-stretch">
        {preview ?? (
          <span
            aria-hidden="true"
            className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple font-display text-2xl font-semibold text-white"
          >
            {initials || <Icon path={iconPath("photo")} className="size-8" />}
            {source ? <Preview source={source} /> : null}
          </span>
        )}
        <div className="flex min-w-0 flex-wrap gap-2">
          <div className="relative">
            <input
              ref={ref}
              id={id}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              onChange={choose}
              disabled={disabled}
              aria-invalid={shownError ? true : undefined}
              aria-describedby={describedBy || undefined}
              className="peer sr-only"
            />
            <label
              htmlFor={id}
              className={cn(
                buttonVariants({ variant: "secondary", size: "sm" }),
                "cursor-pointer peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-disabled:pointer-events-none peer-disabled:opacity-45"
              )}
            >
              <Icon path={iconPath("photo")} />
              {source ? "Trocar imagem" : "Escolher imagem"}
            </label>
          </div>
          {action}
        </div>
      </div>
      {description ? <FieldDescription id={descriptionId}>{description}</FieldDescription> : null}
      {shownError ? (
        <FieldError id={errorId} className="flex items-start gap-1.5">
          <Icon path={iconPath("error")} className="mt-px size-[18px]" />
          <span>{shownError}</span>
        </FieldError>
      ) : null}
    </Field>
  )
}

function Preview({ source }: { source: ImageSource }) {
  const [broken, setBroken] = React.useState<ImageSource | null>(null)
  const show = useImageSource(source)

  if (broken === source) return null
  return <img ref={show} alt="" onError={() => setBroken(source)} className="absolute inset-0 size-full object-cover" />
}

/** Without a type from the browser, only the server can tell what the file is. */
function isAcceptedImage(file: File): boolean {
  return file.size <= MAX_BYTES && (file.type === "" || ACCEPTED_TYPES.includes(file.type))
}

export { ImageUpload, REFUSED_IMAGE_TEXT }
export type { ImageUploadProps }
