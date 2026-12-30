"use client"

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { Textarea } from "@meujogo/ui/components/ui/textarea"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { errorText, mayHaveBeenWritten } from "../../lib/api-client"
import { DetailScreen } from "../group-shell/detail-screen"
import { isAdminRole } from "../group-shell/roles"
import { isPreviousScreen } from "../group-shell/screen-history"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { readBatch } from "./batch-names"
import { plain, repeatedNames } from "./player-names"
import { countActivePlayers, createPlayersBatch, usePlayersMutation } from "./player-queries"
import { SaveButton } from "../forms/save-button"

export function PlayersBatchScreen() {
  const { group } = useCurrentGroup()
  if (!group) return null

  return isAdminRole(group.role) ? <BatchForm slug={group.slug} /> : <NotAllowed slug={group.slug} />
}

function BatchFrame({ slug, footer, children }: { slug: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <DetailScreen title="Quem joga?" parentPath={tabPath(slug, "group")} footer={footer}>
      {children}
    </DetailScreen>
  )
}

function BatchForm({ slug }: { slug: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const id = useId()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  // The screen stays up for a while after a way out is taken, and must not take another one.
  const isLeaving = useRef(false)
  const [text, setText] = useState("")
  const [wasSubmitted, setWasSubmitted] = useState(false)
  const creation = usePlayersMutation(slug, {
    unsaved: "Os jogadores não foram adicionados.",
    write: (names: string[]) => createPlayersBatch(slug, { names }),
  })
  // Still locked after the success, or a second tap on the way out would create everyone twice.
  const isLocked = creation.isPending || creation.isSuccess

  const listPath = `/g/${slug}/manage/players`
  const isUnsure = creation.error !== null && mayHaveBeenWritten(creation.error)
  const { names, error } = readBatch(text)
  const repeated = repeatedNames(names)
  const repeatedKeys = new Set(repeated.map(({ name }) => plain(name)))
  const isEmpty = text.trim() === ""
  const fieldError = isEmpty && !wasSubmitted ? null : error

  async function announce(createdCount: number) {
    const total = await countActivePlayers(queryClient, slug).catch(() => null)
    const news =
      total === null
        ? `${countOf(createdCount)} ${createdCount === 1 ? "adicionado" : "adicionados"}.`
        : `${countOf(total)} no grupo.`
    toast.success(`${news} Agora é mandar o convite.`)
  }

  /** Leaves a single list in the history, and no way back to the form that was sent. */
  function leaveToList() {
    if (isLeaving.current) return
    isLeaving.current = true
    if (isPreviousScreen(listPath)) router.back()
    else router.replace(listPath)
  }

  function skip(event: { preventDefault: () => void }) {
    if (isLeaving.current || isPreviousScreen(listPath)) {
      event.preventDefault()
      leaveToList()
    } else {
      isLeaving.current = true
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isLocked) return
    setWasSubmitted(true)
    if (error) {
      fieldRef.current?.focus()
      return
    }
    creation.mutate(names, {
      onSuccess: (players) => {
        leaveToList()
        void announce(players.length)
      },
    })
  }

  const actions = (
    <ActionBar>
      {creation.error ? (
        <ErrorMessage>
          {isUnsure
            ? "Não deu para confirmar se os jogadores entraram. Confira a lista antes de tentar de novo."
            : errorText(creation.error)}
        </ErrorMessage>
      ) : null}
      {isUnsure ? (
        <Link
          href={listPath}
          onNavigate={(event) => {
            event.preventDefault()
            leaveToList()
          }}
          className={buttonVariants({ variant: "secondary" })}
        >
          Ver a lista
        </Link>
      ) : null}
      <SaveButton type="submit" form={`${id}-form`} isSaving={isLocked}>
        {names.length > 0 ? `Adicionar ${countOf(names.length)}` : "Adicionar jogadores"}
      </SaveButton>
      <Link
        href={`/g/${slug}`}
        onNavigate={skip}
        className={buttonVariants({ variant: "ghost" })}
      >
        Pular
      </Link>
    </ActionBar>
  )

  return (
    <BatchFrame slug={slug} footer={actions}>
      <form id={`${id}-form`} noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
        <Field data-invalid={fieldError ? true : undefined}>
          <FieldLabel htmlFor={id}>Nomes</FieldLabel>
          <FieldDescription id={`${id}-help`}>
            Um nome por linha. Ninguém precisa ter conta agora: depois cada um se acha pelo convite.
          </FieldDescription>
          <Textarea
            ref={fieldRef}
            id={id}
            value={text}
            onChange={(event) => setText(event.target.value)}
            readOnly={isLocked}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? `${id}-help ${id}-error` : `${id}-help`}
            className="max-h-[45svh] min-h-40 bg-surface"
          />
          {fieldError ? <ErrorMessage id={`${id}-error`}>{fieldError}</ErrorMessage> : null}
        </Field>
        <div role="status" className="flex flex-col gap-1 text-sm empty:hidden">
          {names.length > 0 ? (
            <p className="font-semibold text-ink">
              <span className="font-num text-base">{names.length}</span> {names.length === 1 ? "jogador" : "jogadores"}
            </p>
          ) : null}
          {repeated.map(({ name, count }) => (
            <p key={name} className="wrap-anywhere text-fg-2">
              {name} aparece {timesOf(count)}.
            </p>
          ))}
        </div>
        {names.length > 0 ? (
          <ListGroup aria-label="Prévia dos jogadores">
            {names.map((name, index) => (
              <ListRow
                key={index}
                start={<PlayerAvatar initials={initialsOf(name)} size={32} />}
                title={name}
                end={
                  repeatedKeys.has(plain(name)) ? <StatusChip icon={iconPath("warning")}>Repetido</StatusChip> : undefined
                }
              />
            ))}
          </ListGroup>
        ) : null}
      </form>
    </BatchFrame>
  )
}

function NotAllowed({ slug }: { slug: string }) {
  return (
    <BatchFrame slug={slug}>
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyTitle>Só quem é admin adiciona jogadores.</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Link href={`/g/${slug}/manage/players`} className={buttonVariants()}>
            Ver jogadores
          </Link>
        </EmptyContent>
      </Empty>
    </BatchFrame>
  )
}

function countOf(count: number): string {
  return count === 1 ? "1 jogador" : `${String(count)} jogadores`
}

function timesOf(count: number): string {
  if (count === 2) return "duas vezes"
  return count === 3 ? "três vezes" : `${String(count)} vezes`
}
