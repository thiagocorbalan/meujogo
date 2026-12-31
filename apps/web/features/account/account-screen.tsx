"use client"

import { useState } from "react"
import type { Account, AccountPlayer } from "@meujogo/shared"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { ThemeSwitcher } from "@meujogo/ui/components/mj/theme-switcher"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { displayName } from "../players/player-names"
import { accountQuery } from "./account-queries"
import { DeleteAccount } from "./delete-account"
import { MyPlayerEditor } from "./my-player-editor"
import { SignOutWithQuestion } from "./sign-out-with-question"

const SIGN_IN_METHODS: Record<Account["signInMethod"], string> = {
  google: "Google",
  email_code: "Código por e-mail",
}

export function AccountScreen() {
  const { access } = useAccess()

  return access.status === "signed_in" ? <AccountDetails key={access.account.id} accountId={access.account.id} /> : null
}

function AccountDetails({ accountId }: { accountId: string }) {
  const { data: account, isError, refetch } = useQuery(accountQuery(accountId))

  return (
    <DetailScreen title="Minha conta" parentPath="/">
      <div className="flex flex-col gap-6">
        {account ? (
          <>
            <ListGroup title="Conta">
              <ListRow height="tall" title={<Wrapped>{account.email}</Wrapped>} meta="E-mail" />
              <ListRow height="tall" title={SIGN_IN_METHODS[account.signInMethod]} meta="Forma de login" />
            </ListGroup>
            <MyPlayers accountId={accountId} players={account.players} />
          </>
        ) : isError ? (
          <LoadError onRetry={() => void refetch()} />
        ) : (
          <AccountLoading />
        )}
        <section className="flex flex-col gap-2">
          <SectionTitle title="Aparência" />
          <ThemeSwitcher className="flex-wrap" />
        </section>
        <div className="flex flex-col items-center gap-2 border-t border-line pt-6">
          <SignOutWithQuestion accountId={accountId} />
          {account ? <DeleteAccount accountId={accountId} isProtected={account.deletion.outcome === "protected"} /> : null}
        </div>
      </div>
    </DetailScreen>
  )
}

/** An address is worth reading whole, and a row cuts a long title. */
function Wrapped({ children }: { children: string }) {
  return <span className="line-clamp-2 leading-tight whitespace-normal wrap-anywhere">{children}</span>
}

type Editing = { isOpen: boolean; entry: AccountPlayer | null }

function MyPlayers({ accountId, players }: { accountId: string; players: readonly AccountPlayer[] }) {
  const [{ isOpen, entry: edited }, setEditing] = useState<Editing>({ isOpen: false, entry: null })

  return (
    <>
      {players.length > 0 ? (
        <ListGroup title="Seus jogadores">
          {players.map((entry) => (
            <ListRow
              key={entry.group.id}
              height="tall"
              start={
                <PlayerAvatar
                  initials={initialsOf(displayName(entry.player))}
                  photo={entry.player.avatarUrl ?? undefined}
                />
              }
              title={displayName(entry.player)}
              meta={entry.player.nickname ? `${entry.group.name} · ${entry.player.name}` : entry.group.name}
              chevron
              onClick={() => setEditing({ isOpen: true, entry })}
            />
          ))}
        </ListGroup>
      ) : null}
      {edited ? (
        <MyPlayerEditor
          accountId={accountId}
          entry={edited}
          isOpen={isOpen}
          onClose={() => setEditing((current) => ({ ...current, isOpen: false }))}
        />
      ) : null}
    </>
  )
}

function AccountLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-6">
      {[2, 1].map((rows) => (
        <div key={rows} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-28" />
          <div className="flex flex-col rounded-xl bg-surface">
            {Array.from({ length: rows }, (_, index) => (
              <div key={index} className="flex h-16 flex-col justify-center gap-2 px-4">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-3 w-20" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
