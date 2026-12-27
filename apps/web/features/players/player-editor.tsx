"use client"

import { useId, useRef, useState, type FormEvent, type RefObject } from "react"
import Link from "next/link"
import { createPlayerRequestSchema, type PlayerWithAttributes, type UpdatePlayerRequest } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { AttributeRating, type AttributeValues } from "@meujogo/ui/components/mj/attribute-rating"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ImageUpload } from "@meujogo/ui/components/mj/image-upload"
import { SectionTitle, StatusChip } from "@meujogo/ui/components/mj/list"
import { Button, buttonVariants } from "@meujogo/ui/components/ui/button"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { ApiError, errorText, mayHaveBeenWritten } from "../../lib/api-client"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { PlayerExit } from "./player-exit"
import { displayName } from "./player-names"
import {
  createPlayer,
  updatePlayer,
  uploadPlayerPhoto,
  useIsSavingPlayers,
  usePlayersMutation,
} from "./player-queries"
import { SaveButton } from "../forms/save-button"

const POSITIONS = [
  { value: "outfield", label: "Linha" },
  { value: "goalkeeper", label: "Goleiro" },
] as const

const TYPES = [
  { value: "regular", label: "Fixo" },
  { value: "guest", label: "Convidado" },
] as const

type PlayerEditorProps = {
  slug: string
  /** Without a player, the sheet registers a new one. */
  player: PlayerWithAttributes | null
  isOpen: boolean
  onClose: () => void
  /** Takes the focus when the player leaves the list, and the row that opened the sheet with it. */
  listRef: RefObject<HTMLElement | null>
}

export function PlayerEditor({ slug, player, isOpen, onClose, listRef }: PlayerEditorProps) {
  const isSaving = useIsSavingPlayers(slug)
  const hasLeftList = useRef(false)

  function close({ leftList = false } = {}) {
    hasLeftList.current = leftList
    onClose()
  }

  function returnFocus() {
    if (!hasLeftList.current) return true
    // Given the list, Base UI would focus its first row, which can be the one about to go away.
    queueMicrotask(() => listRef.current?.focus())
    return false
  }

  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open || isSaving ? undefined : close())}>
      <SheetContent
        side="bottom"
        finalFocus={returnFocus}
        className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 overflow-hidden"
      >
        <SheetHeader className="pr-14">
          <SheetTitle className="truncate">{player ? displayName(player) : "Novo jogador"}</SheetTitle>
        </SheetHeader>
        <PlayerForm
          key={player?.id ?? "new"}
          slug={slug}
          player={player}
          onClose={() => close()}
          onLeaveList={() => close({ leftList: true })}
        />
      </SheetContent>
    </Sheet>
  )
}

type Details = Pick<PlayerWithAttributes, "name" | "nickname" | "position" | "type">

type Saving = {
  details: Details
  /** Only for a new player; the ones left out are up to the API. */
  attributes: Partial<AttributeValues>
  photo: File | null
}

type PlayerFormProps = Pick<PlayerEditorProps, "slug" | "player" | "onClose"> & { onLeaveList: () => void }

function PlayerForm({ slug, player: initialPlayer, onClose, onLeaveList }: PlayerFormProps) {
  const [player, setPlayer] = useState(initialPlayer)
  const [name, setName] = useState(player?.name ?? "")
  const [nickname, setNickname] = useState(player?.nickname ?? "")
  const [position, setPosition] = useState(player?.position ?? "outfield")
  const [type, setType] = useState(player?.type ?? "regular")
  const [attributes, setAttributes] = useState<Partial<AttributeValues>>(player ? attributesOf(player) : {})
  const [photo, setPhoto] = useState<File | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [wasRatingLeft, setWasRatingLeft] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const isSaving = useIsSavingPlayers(slug)
  const save = usePlayersMutation(slug, (saving: Saving) => savePlayer(slug, player, saving))
  const rate = usePlayersMutation(slug, updateThisPlayer)
  const isUnsure = !player && save.error !== null && mayHaveBeenWritten(save.error)
  const hasUnsavedRating = player !== null && !sameAttributes(attributes, attributesOf(player))

  function updateThisPlayer(changes: UpdatePlayerRequest) {
    if (!player) throw new Error("There is no player to update")
    return updatePlayer(slug, player.id, changes)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isSaving) return
    const parsed = createPlayerRequestSchema.safeParse({ name, nickname })
    if (!parsed.success) {
      setNameError(parsed.error.issues[0].message)
      nameRef.current?.focus()
      return
    }
    setNameError(null)
    setPhotoError(null)
    const details = { name: parsed.data.name, nickname: parsed.data.nickname ?? null, position, type }
    if (player && !photo && !hasChanges(changesOf(player, details))) {
      // The failure of a previous try no longer applies.
      save.reset()
      leave()
      return
    }
    save.mutate(
      { details, attributes: player ? {} : attributes, photo },
      { onSuccess: ({ player: saved, photoFailure }) => finish(saved, photoFailure) }
    )
  }

  /** A rating that was changed and not saved keeps the sheet open, so it is not lost in silence. */
  function leave() {
    setWasRatingLeft(hasUnsavedRating)
    if (!hasUnsavedRating) onClose()
  }

  function finish(saved: PlayerWithAttributes, photoFailure: unknown) {
    const savedName = displayName(saved)
    if (!player) {
      onClose()
      if (photoFailure) {
        toast.error(`${savedName} está no grupo, mas a foto não subiu.`, { description: errorText(photoFailure) })
      } else {
        toast.success(`${savedName} está no grupo.`)
      }
      return
    }

    setPlayer(saved)
    if (photoFailure) {
      setPhotoError(errorText(photoFailure))
      // A refused file would be refused again; any other failure may pass.
      if (photoFailure instanceof ApiError && photoFailure.status < 500) setPhoto(null)
      return
    }
    setPhoto(null)
    toast.success(`${savedName} atualizado.`)
    leave()
  }

  function submitRating() {
    rate.mutate(attributes, {
      onSuccess: (saved) => {
        setPlayer(saved)
        toast.success("Atributos salvos.")
      },
    })
  }

  const rating = (
    <section className="flex flex-col gap-4">
      <div>
        <SectionTitle
          title="Atributos de jogo"
          action={player && !player.attributesRatedAt ? <StatusChip>Não avaliado</StatusChip> : undefined}
        />
        <p className="mt-1 text-sm text-muted-foreground">Só você e os admins veem isso.</p>
      </div>
      <AttributeRating
        label="Atributos de jogo"
        value={attributes}
        onChange={setAttributes}
        optional={!player}
        disabled={isSaving}
      />
    </section>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <ImageUpload
          label="Foto"
          initials={initialsOf(nickname.trim() || name)}
          currentUrl={player?.avatarUrl}
          file={photo}
          onFileChange={(file) => {
            setPhoto(file)
            setPhotoError(null)
          }}
          error={photoError ?? undefined}
          disabled={isSaving}
        />
        <Field data-invalid={nameError ? true : undefined}>
          <FieldLabel htmlFor={`${id}-name`}>Nome</FieldLabel>
          <Input
            ref={nameRef}
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            aria-required="true"
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
          />
          {nameError ? <ErrorMessage id={`${id}-name-error`}>{nameError}</ErrorMessage> : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-nickname`}>Apelido</FieldLabel>
          <Input
            id={`${id}-nickname`}
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            autoComplete="off"
          />
        </Field>
        <ChoiceField label="Posição" options={POSITIONS} value={position} onChange={setPosition} disabled={isSaving} />
        <ChoiceField label="Tipo" options={TYPES} value={type} onChange={setType} disabled={isSaving} />
        {player ? null : rating}
        {save.error ? (
          <ErrorMessage>
            {isUnsure
              ? `Não deu para confirmar se ${save.variables.details.name} entrou. Confira a lista antes de tentar de novo.`
              : errorText(save.error)}
          </ErrorMessage>
        ) : null}
        {isUnsure ? (
          <Button variant="secondary" onClick={onClose}>
            Ver a lista
          </Button>
        ) : null}
        {wasRatingLeft && hasUnsavedRating ? (
          <p role="alert" className="flex items-start gap-1.5 text-sm font-semibold text-foreground">
            <Icon path={iconPath("warning")} className="mt-px size-[18px] text-ink" />
            <span>Os atributos mudaram. Falta tocar em Salvar atributos.</span>
          </p>
        ) : null}
        <SaveButton type="submit" isSaving={save.isPending} disabled={isSaving}>
          {player ? "Salvar" : "Adicionar"}
        </SaveButton>
        {player ? null : (
          <Link href={`/g/${slug}/manage/players/new?batch`} className={buttonVariants({ variant: "ghost" })}>
            Adicionar vários de uma vez
          </Link>
        )}
      </form>
      {player ? (
        <>
          <div className="flex flex-col gap-4">
            {rating}
            {rate.error ? <ErrorMessage>{errorText(rate.error)}</ErrorMessage> : null}
            <SaveButton variant="secondary" isSaving={rate.isPending} disabled={isSaving} onClick={submitRating}>
              Salvar atributos
            </SaveButton>
          </div>
          <PlayerExit slug={slug} player={player} onDone={onLeaveList} />
        </>
      ) : null}
    </div>
  )
}

/** The photo goes last, because it needs the player to exist; its failure does not undo the rest. */
async function savePlayer(
  slug: string,
  player: PlayerWithAttributes | null,
  { details, attributes, photo }: Saving
): Promise<{ player: PlayerWithAttributes; photoFailure: unknown }> {
  const saved = player
    ? await saveChanges(slug, player, changesOf(player, details))
    : await createPlayer(slug, { ...details, ...attributes })
  if (!photo) return { player: saved, photoFailure: null }
  try {
    const avatarUrl = await uploadPlayerPhoto(slug, saved.id, photo)
    return { player: { ...saved, avatarUrl }, photoFailure: null }
  } catch (photoFailure) {
    return { player: saved, photoFailure }
  }
}

async function saveChanges(
  slug: string,
  player: PlayerWithAttributes,
  changes: UpdatePlayerRequest
): Promise<PlayerWithAttributes> {
  return hasChanges(changes) ? updatePlayer(slug, player.id, changes) : player
}

function changesOf(player: PlayerWithAttributes, details: Details): UpdatePlayerRequest {
  return Object.fromEntries(Object.entries(details).filter(([field, value]) => value !== player[field as keyof Details]))
}

function hasChanges(changes: UpdatePlayerRequest): boolean {
  return Object.keys(changes).length > 0
}

function attributesOf({ skill, fieldPosition, pace }: PlayerWithAttributes): AttributeValues {
  return { skill, fieldPosition, pace }
}

function sameAttributes(one: Partial<AttributeValues>, other: AttributeValues): boolean {
  return one.skill === other.skill && one.fieldPosition === other.fieldPosition && one.pace === other.pace
}
