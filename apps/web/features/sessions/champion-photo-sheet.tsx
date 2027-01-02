import { useRef, useState, type ComponentProps, type FormEvent } from "react"
import { ImageUpload } from "@meujogo/ui/components/mj/image-upload"
import { EmptyPhotoFrame, PhotoFrame } from "@meujogo/ui/components/mj/photo-frame"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { refusedImageText, useSendChampionPhoto } from "./champion-photo-queries"
import { isSavingSession } from "./session-queries"

type ChampionPhotoFormProps = {
  slug: string
  sessionId: string
  accountId: string
  /** The one that is saved. */
  url: string | null
  onSaved: () => void
}

type ChampionPhotoSheetProps = ChampionPhotoFormProps & {
  isOpen: boolean
  onClose: () => void
  finalFocus: ComponentProps<typeof SheetContent>["finalFocus"]
}

export function ChampionPhotoSheet({ isOpen, onClose, finalFocus, ...form }: ChampionPhotoSheetProps) {
  const queryClient = useQueryClient()
  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open || isSavingSession(queryClient, form.slug) ? undefined : onClose())}>
      <SheetContent
        side="bottom"
        finalFocus={finalFocus}
        className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 overflow-hidden"
      >
        <SheetHeader className="pr-14">
          <SheetTitle>Foto do campeão</SheetTitle>
          <SheetDescription>Só quem é do grupo vê.</SheetDescription>
        </SheetHeader>
        <ChampionPhotoForm {...form} />
      </SheetContent>
    </Sheet>
  )
}

function ChampionPhotoForm({ slug, sessionId, accountId, url, onSaved }: ChampionPhotoFormProps) {
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [isMissing, setIsMissing] = useState(false)
  const sending = useSendChampionPhoto({ slug, sessionId, accountId })
  const refusal = refusedImageText(sending.error)

  function choose(chosen: File) {
    setFile(chosen)
    setIsMissing(false)
    if (sending.error) sending.reset()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isSavingSession(queryClient, slug)) return
    if (!file) {
      setIsMissing(true)
      inputRef.current?.focus()
      return
    }
    sending.mutate(file, {
      onSuccess: () => {
        toast.success("Foto do campeão salva.")
        onSaved()
      },
      onError: (error) => {
        // It would be refused again.
        if (refusedImageText(error) !== null) setFile(null)
      },
    })
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      <ImageUpload
        ref={inputRef}
        label="Foto"
        file={file}
        currentUrl={url}
        onFileChange={choose}
        preview={<PhotoFrame source={file ?? url} alt="" fallback={<EmptyPhotoFrame />} />}
        error={refusal ?? (isMissing ? "Escolha uma imagem." : undefined)}
        disabled={sending.isPending}
      />
      {sending.error && refusal === null ? <SaveFailure error={sending.error} /> : null}
      <SaveButton type="submit" isSaving={sending.isPending}>
        Salvar
      </SaveButton>
    </form>
  )
}
