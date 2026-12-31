import { useRef, useState, type FormEvent } from "react"
import type { AccountPlayer, UpdateMyPlayerRequest } from "@meujogo/shared"
import { ImageUpload } from "@meujogo/ui/components/mj/image-upload"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { focusTitle } from "../navigation/focus-title"
import { displayName, readNames, type NameTexts } from "../players/player-names"
import { isMyPlayerGone, isSavingMyPlayer, PhotoRefusedError, useSaveMyPlayer } from "./my-player-saving"

type MyPlayerEditorProps = {
  accountId: string
  /** It stays while the sheet closes. */
  entry: AccountPlayer
  isOpen: boolean
  onClose: () => void
}

/** The person's own player in one group. */
export function MyPlayerEditor({ accountId, entry, isOpen, onClose }: MyPlayerEditorProps) {
  const queryClient = useQueryClient()
  const isRowGone = useRef(false)

  function close({ rowStays }: { rowStays: boolean }) {
    isRowGone.current = !rowStays
    onClose()
  }

  function returnFocus() {
    if (!isRowGone.current) return true
    queueMicrotask(focusTitle)
    return false
  }

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => (open || isSavingMyPlayer(queryClient) ? undefined : close({ rowStays: true }))}
    >
      <SheetContent
        side="bottom"
        finalFocus={returnFocus}
        className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 overflow-hidden"
      >
        <SheetHeader className="pr-14">
          <SheetTitle className="truncate">{displayName(entry.player)}</SheetTitle>
          <SheetDescription className="truncate">{entry.group.name}</SheetDescription>
        </SheetHeader>
        <MyPlayerForm key={entry.group.id} accountId={accountId} entry={entry} onDone={close} />
      </SheetContent>
    </Sheet>
  )
}

type MyPlayerFormProps = Pick<MyPlayerEditorProps, "accountId" | "entry"> & {
  onDone: (outcome: { rowStays: boolean }) => void
}

function MyPlayerForm({ accountId, entry, onDone }: MyPlayerFormProps) {
  const { player } = entry
  const queryClient = useQueryClient()
  const [texts, setTexts] = useState<NameTexts>({ name: player.name, nickname: player.nickname ?? "" })
  const [photo, setPhoto] = useState<File | null>(null)
  const [savedPhoto, setSavedPhoto] = useState<File | null>(null)
  const [errors, setErrors] = useState<Partial<NameTexts>>({})
  const nameRef = useRef<HTMLInputElement>(null)
  const nicknameRef = useRef<HTMLInputElement>(null)
  const save = useSaveMyPlayer({ accountId, entry, onPhotoSaved: () => setSavedPhoto(photo) })
  const photoError = save.error instanceof PhotoRefusedError ? save.error.message : undefined
  const isPhotoSaved = photo !== null && photo === savedPhoto
  const newPhoto = isPhotoSaved ? null : photo
  // The refusal of the photo is in its field, and the change of account in a notice.
  const failure = photoError || save.error instanceof AccountChangedError ? null : save.error

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isSavingMyPlayer(queryClient)) return
    const { names, errors: found } = readNames(player, texts)
    setErrors(found)
    if (!names) {
      const firstWrong = found.name ? nameRef : nicknameRef
      firstWrong.current?.focus()
      return
    }
    const changes: UpdateMyPlayerRequest = {
      ...(names.name === player.name ? {} : { name: names.name }),
      ...(names.nickname === player.nickname ? {} : { nickname: names.nickname }),
    }
    const hasChanges = Object.keys(changes).length > 0
    if (!hasChanges && !newPhoto) {
      onDone({ rowStays: true })
      return
    }
    save.mutate(
      { changes: hasChanges ? changes : null, photo: newPhoto, hasSavedPhoto: savedPhoto !== null },
      {
        onSuccess: () => {
          toast.success("Seus dados foram salvos.")
          onDone({ rowStays: true })
        },
        onError: (error) => {
          // It would be refused again.
          if (error instanceof PhotoRefusedError) setPhoto(savedPhoto)
          if (isMyPlayerGone(error)) onDone({ rowStays: false })
        },
      }
    )
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      <ImageUpload
        label="Foto"
        initials={initialsOf(texts.nickname.trim() || texts.name)}
        currentUrl={player.avatarUrl}
        file={photo}
        onFileChange={(file) => {
          setPhoto(file)
          if (save.error) save.reset()
        }}
        error={photoError}
        disabled={save.isPending}
      />
      <TextField
        ref={nameRef}
        label="Nome"
        aria-required="true"
        value={texts.name}
        onChange={(name) => setTexts((current) => ({ ...current, name }))}
        error={errors.name}
        readOnly={save.isPending}
      />
      <TextField
        ref={nicknameRef}
        label="Apelido"
        value={texts.nickname}
        onChange={(nickname) => setTexts((current) => ({ ...current, nickname }))}
        error={errors.nickname}
        readOnly={save.isPending}
      />
      {failure ? (
        <SaveFailure error={failure} context={isPhotoSaved ? "A foto foi salva, mas o resto não." : undefined} />
      ) : null}
      <SaveButton type="submit" isSaving={save.isPending}>
        Salvar
      </SaveButton>
    </form>
  )
}
