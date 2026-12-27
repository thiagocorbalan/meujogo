import {
  accountSchema,
  ownerMustTransferGroupErrorSchema,
  type Account,
  type AccountDeletion,
  type AccountPlayer,
  type UpdateMyPlayerRequest,
} from "@meujogo/shared"
import { useRef, type RefObject } from "react"
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { apiDelete, ApiError, apiGet, isSessionOver, mayHaveBeenWritten } from "../../lib/api-client"
import { ACCESS_QUERY_KEY, apiQueryDefaults } from "../../lib/query-client"
import { AccountChangedError, AccountNotConfirmedError, confirmAccount } from "../access/access-query"
import { forgetAccount } from "../access/sign-out"
import { refreshMembers } from "../members/member-queries"
import { isPlayerRemoved, refreshPlayers, statusOf, storeMyPlayer, updateMyPlayer, uploadPlayerPhoto } from "../players/player-queries"

export const NOTHING_DELETED_TEXT = "Outra conta entrou neste navegador. Nenhuma conta foi excluída."
const MAYBE_DELETED_TEXT = "Outra conta entrou neste navegador. Não deu para confirmar se a sua foi excluída."
export const SESSION_OVER_TEXT = "Sua sessão acabou, e a conta não foi excluída. Entre de novo para tentar."
const PLAYER_GONE_TEXT = "Este jogador não está mais disponível."

/** What the API knows of the account on the screen, never of another one that signed in on another tab. */
export function accountQuery(email: string) {
  return queryOptions({
    queryKey: ["account", email],
    queryFn: async ({ client }) => {
      const account = await apiGet("/me/account", accountSchema)
      if (account.email === email) return account
      // Not awaited: the new access throws this query away, and it has to answer before that.
      void client.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      throw new AccountChangedError()
    },
    ...apiQueryDefaults,
    // The players and the groups change on other screens, and by the hand of other people.
    staleTime: 0,
  })
}

/** Reads the account now, and not through a read that started before what changed it. */
export async function rereadAccount(client: QueryClient, email: string): Promise<Account> {
  const query = accountQuery(email)
  await client.cancelQueries({ queryKey: query.queryKey })
  return client.fetchQuery({ ...query, retry: false })
}

/* ------------------------------------------------------------------ */
/* Deleting the account                                                */
/* ------------------------------------------------------------------ */

/** The request may have worked: the account was still there, or could not be looked for, when it was last checked. */
export class DeletionNotConfirmedError extends Error {
  constructor(cause: unknown) {
    super("The deletion could not be confirmed", { cause })
    this.name = "DeletionNotConfirmedError"
  }
}

const DELETION_KEY = ["delete-account"]

/** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
export function isDeletingAccount(client: QueryClient): boolean {
  return client.isMutating({ mutationKey: DELETION_KEY }) > 0
}

export function useDeleteAccount(email: string) {
  const queryClient = useQueryClient()
  const mayBeDeleted = useRef(false)
  return useMutation({
    mutationKey: DELETION_KEY,
    mutationFn: () => deleteAccount(queryClient, email, mayBeDeleted),
    networkMode: "always",
    onSuccess: forgetAccount,
    // Here, and not where it is called, because the new access takes the screen away.
    onError: (error) => {
      if (error instanceof AccountChangedError) {
        toast.error(mayBeDeleted.current ? MAYBE_DELETED_TEXT : NOTHING_DELETED_TEXT)
      } else if (isSessionOver(error)) {
        toast.error(SESSION_OVER_TEXT)
        void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      }
    },
  })
}

/** Resolves only when the account is gone. */
async function deleteAccount(client: QueryClient, email: string, mayBeDeleted: RefObject<boolean>): Promise<void> {
  try {
    await confirmAccount(client, email)
  } catch (error) {
    // The answer of an earlier try was lost, and the missing session tells what became of it.
    if (mayBeDeleted.current && isSessionOver(error)) return
    throw error
  }
  try {
    await apiDelete("/me")
  } catch (error) {
    if (isSessionOver(error)) return
    mayBeDeleted.current = isOutcomeUnknown(error)
    if (!mayBeDeleted.current) throw error
    try {
      await confirmAccount(client, email)
    } catch (sessionError) {
      if (isSessionOver(sessionError)) return
      throw sessionError instanceof AccountChangedError ? sessionError : new DeletionNotConfirmedError(error)
    }
    throw new DeletionNotConfirmedError(error)
  }
}

/** The API can also fail after the deletion, while it takes the cookie away. */
function isOutcomeUnknown(error: unknown): boolean {
  if (!(error instanceof Error)) return true
  return mayHaveBeenWritten(error) || (error instanceof ApiError && error.status >= 500 && error.code !== "account_busy")
}

/** What the refusal says that the deletion would do now, or `null` when it is not about that. */
export function deletionRefusedAs(error: unknown): AccountDeletion | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "superadmin_is_protected") return { outcome: "protected" }
  const refusal = ownerMustTransferGroupErrorSchema.safeParse(error)
  return refusal.success ? { outcome: "must_transfer", groups: refusal.data.details.groups } : null
}

export function storeDeletion(client: QueryClient, email: string, deletion: AccountDeletion): void {
  client.setQueryData(accountQuery(email).queryKey, (account) => account && { ...account, deletion })
}

/* ------------------------------------------------------------------ */
/* The person's own players                                            */
/* ------------------------------------------------------------------ */

type Saving = { changes: UpdateMyPlayerRequest | null; photo: File | null }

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
  email: string
  entry: AccountPlayer
  onPhotoSaved: () => void
}

/** The photo goes first: only the API can tell that a file is no image, and then nothing else is saved. */
export function useSaveMyPlayer({ email, entry: { group, player }, onPhotoSaved }: SaveMyPlayerOptions) {
  const queryClient = useQueryClient()
  const wasPhotoSaved = useRef(false)
  const { slug } = group

  async function store(changes: Partial<AccountPlayer["player"]>) {
    const { queryKey } = accountQuery(email)
    await queryClient.cancelQueries({ queryKey })
    queryClient.setQueryData(queryKey, (account) => account && withPlayer(account, group.id, changes))
    await storeMyPlayer(queryClient, slug, player.id, changes)
    refreshMembers(queryClient, slug)
  }

  return useMutation({
    mutationKey: SAVING_KEY,
    mutationFn: async ({ changes, photo }: Saving): Promise<void> => {
      wasPhotoSaved.current = false
      if (photo) {
        await confirmAccount(queryClient, email)
        const avatarUrl = await uploadPlayerPhoto(slug, player.id, photo).catch(refuseImage)
        wasPhotoSaved.current = true
        await store({ avatarUrl })
        onPhotoSaved()
      }
      if (changes) {
        // Again, because an upload takes long enough for somebody else to sign in.
        await confirmAccount(queryClient, email)
        const { name, nickname } = await updateMyPlayer(slug, changes)
        await store({ name, nickname })
      }
    },
    networkMode: "always",
    onError: (error) => {
      if (error instanceof AccountChangedError) {
        const news = wasPhotoSaved.current ? "Só a foto foi salva." : "Nada foi salvo."
        toast.error(`Outra conta entrou neste navegador. ${news}`)
        return
      }
      // Reading again without the session would take the screen away, with what was typed on it.
      if (error instanceof AccountNotConfirmedError || error instanceof PhotoRefusedError || isSessionOver(error)) return
      if (isMyPlayerGone(error)) {
        toast.error(PLAYER_GONE_TEXT)
        queryClient.setQueryData(accountQuery(email).queryKey, (account) => account && withoutPlayer(account, group.id))
        void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
      }
      void queryClient.invalidateQueries({ queryKey: accountQuery(email).queryKey })
      refreshPlayers(queryClient, slug)
    },
  })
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
