import type { Account, AccountPlayer, UpdateMyPlayerRequest } from "@meujogo/shared"
import { useRef } from "react"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { ApiError, isSessionOver } from "../../lib/api-client"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { AccountNotConfirmedError } from "../../lib/account-errors"
import { confirmAccount, isAnotherSignedIn, isStillSignedIn } from "../access/access-query"
import { refreshMembers } from "../members/member-queries"
import { isPlayerRemoved, refreshPlayers, statusOf, storeMyPlayer, updateMyPlayer, uploadPlayerPhoto } from "../players/player-queries"
import { accountQuery } from "./account-queries"

const PLAYER_GONE_TEXT = "Este jogador não está mais disponível."

type Saving = {
  changes: UpdateMyPlayerRequest | null
  photo: File | null
  /** An earlier try, on the same form, saved a photo. */
  hasSavedPhoto: boolean
}

/** The photo was refused for what it is, so nothing at all was saved. */
export class PhotoRefusedError extends Error {
  constructor(cause: ApiError) {
    super(cause.message, { cause })
    this.name = "PhotoRefusedError"
  }
}

const SAVING_KEY = ["save-my-player"]

export function isSavingMyPlayer(client: QueryClient): boolean {
  return client.isMutating({ mutationKey: SAVING_KEY }) > 0
}

type SaveMyPlayerOptions = {
  accountId: string
  entry: AccountPlayer
  onPhotoSaved: () => void
}

/** The photo goes first: only the API can tell that a file is no image, and then nothing else is saved. */
export function useSaveMyPlayer({ accountId, entry: { group, player }, onPhotoSaved }: SaveMyPlayerOptions) {
  const queryClient = useQueryClient()
  /** In the try that is running, or was the last. */
  const wasPhotoSaved = useRef(false)
  const { slug } = group

  async function store(changes: Partial<AccountPlayer["player"]>) {
    // Canceling would stop what the next account is reading.
    if (!isStillSignedIn(queryClient, accountId)) return
    const { queryKey } = accountQuery(accountId)
    await queryClient.cancelQueries({ queryKey })
    queryClient.setQueryData(queryKey, (account) => account && withPlayer(account, group.id, changes))
    await storeMyPlayer(queryClient, slug, player.id, changes)
    refreshMembers(queryClient, slug)
  }

  return useMutation({
    mutationKey: SAVING_KEY,
    mutationFn: async (saving: Saving): Promise<void> => {
      const { changes, photo } = saving
      wasPhotoSaved.current = false
      if (photo) {
        await confirmAccount(queryClient, accountId, savedSoFar(wasPhotoSaved.current, saving))
        const avatarUrl = await uploadPlayerPhoto(slug, player.id, photo).catch(refuseImage)
        wasPhotoSaved.current = true
        await store({ avatarUrl })
        onPhotoSaved()
      }
      if (changes) {
        // Again, because an upload takes long enough for somebody else to sign in.
        await confirmAccount(queryClient, accountId, savedSoFar(wasPhotoSaved.current, saving))
        const { name, nickname } = await updateMyPlayer(slug, changes)
        await store({ name, nickname })
      }
    },
    networkMode: "always",
    // The callbacks can be of a later render, with the account that signed in since then.
    onMutate: () => accountId,
    onError: (error, _saving, sender = accountId) => {
      if (isAnotherSignedIn(queryClient, sender)) return
      // Reading again without the session would take the screen away, with what was typed on it.
      if (error instanceof AccountNotConfirmedError || error instanceof PhotoRefusedError || isSessionOver(error)) return
      if (isMyPlayerGone(error)) {
        toast.error(PLAYER_GONE_TEXT)
        queryClient.setQueryData(accountQuery(accountId).queryKey, (account) => account && withoutPlayer(account, group.id))
        void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      }
      void queryClient.invalidateQueries({ queryKey: accountQuery(accountId).queryKey })
      refreshPlayers(queryClient, slug)
    },
  })
}

function savedSoFar(wasPhotoSaved: boolean, { photo, hasSavedPhoto }: Saving): string {
  if (wasPhotoSaved || (hasSavedPhoto && !photo)) return "Só a foto foi salva."
  return hasSavedPhoto ? "A última mudança não foi salva." : "Nada foi salvo."
}

export function isMyPlayerGone(error: unknown): boolean {
  return [403, 404].includes(statusOf(error) ?? 0) || isPlayerRemoved(error)
}

function refuseImage(error: unknown): never {
  const isRefused = error instanceof ApiError && ["invalid_image", "image_too_large"].includes(error.code ?? "")
  throw isRefused ? new PhotoRefusedError(error) : error
}

function withPlayer(account: Account, groupId: string, changes: Partial<AccountPlayer["player"]>): Account {
  const players = account.players.map((entry) =>
    entry.group.id === groupId ? { ...entry, player: { ...entry.player, ...changes } } : entry
  )
  return { ...account, players }
}

function withoutPlayer(account: Account, groupId: string): Account {
  return { ...account, players: account.players.filter(({ group }) => group.id !== groupId) }
}
