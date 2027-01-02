import {
  ownerMustTransferGroupErrorSchema,
  type Account,
  type AccountDeletion,
  type DeleteAccountRequest,
} from "@meujogo/shared"
import { useRef, type RefObject } from "react"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { apiDelete, ApiError, isSessionOver, mayHaveBeenWritten } from "../../lib/api-client"
import { AccountChangedError } from "../../lib/account-errors"
import { warnAccountChanged } from "../../lib/account-notice"
import { confirmAccount, isAnotherSignedIn } from "../access/access-query"
import { useDeviceAccount, type DeviceAccount, type Refusal, type Unsent } from "../access/device-account"
import { forgetAccount, forgetDeletedAccount, forgetSignedOutAccount } from "../access/sign-out"
import { accountQuery, rereadAccount } from "./account-queries"

const NOTHING_DELETED_TEXT = "Nenhuma conta foi excluída."
const MAYBE_DELETED_TEXT = "Não deu para confirmar se a sua foi excluída."
const SESSION_OVER_TEXT = "Sua sessão acabou antes da exclusão. Entre de novo para conferir a conta."
const CHANGED_TEXT = "Sua conta mudou desde que você abriu esta tela. Confere de novo."

const NOTHING_UNSENT: Unsent = { count: 0, isKnown: true, refusals: [] }

export type AskableDeletion = Exclude<AccountDeletion, { outcome: "protected" }>

/** What the person is asked about: the account, and what would be lost with it. */
export type DeletionReading = { account: Account; unsent: Unsent }

/** The request may have worked: the account was still there, or could not be looked for, when it was last checked. */
export class DeletionNotConfirmedError extends Error {
  constructor(cause: unknown) {
    super("The deletion could not be confirmed", { cause })
    this.name = "DeletionNotConfirmedError"
  }
}

/** Nothing was deleted, because it would not be what the person agreed to. The message is for them. */
export class DeletionChangedError extends Error {
  /** `null` when it could not be read. */
  readonly latest: Account | null

  constructor(latest: Account | null, message = CHANGED_TEXT) {
    super(message)
    this.name = "DeletionChangedError"
    this.latest = latest
  }
}

/** Nothing was deleted, because there is more to lose than the person agreed to. */
export class UnsentGrewError extends Error {
  readonly latest: Unsent

  constructor(latest: Unsent) {
    super("There is more to lose than what was agreed to")
    this.name = "UnsentGrewError"
    this.latest = latest
  }
}

type Confirmation = {
  shown: Account
  /** What the person agreed to lose. */
  unsent: Unsent
  /** Otherwise the account is read again, and what changed has to be agreed to before anything is sent. */
  isUpToDate: boolean
}

const DELETION_KEY = ["delete-account"]

export function useAccountDeletion(accountId: string) {
  const queryClient = useQueryClient()
  const device = useDeviceAccount()
  /** The answer of a try was lost. A missing session then may be because it worked, but it can also be over by itself. */
  const mayBeDeleted = useRef(false)

  /** The callbacks can be of a later render, with the account that signed in since then. */
  const onMutate = () => accountId

  // For the whole mutation, and not where it is called, because the new access takes the screen away.
  function onError(error: Error, _input: unknown, sender = accountId) {
    if (error instanceof AccountChangedError) {
      warnAccountChanged(mayBeDeleted.current ? MAYBE_DELETED_TEXT : NOTHING_DELETED_TEXT)
    } else if (isAnotherSignedIn(queryClient, sender)) {
      return
    } else if (isSessionOver(error)) {
      if (mayBeDeleted.current) return forgetAccount(device, sender)
      toast.error(SESSION_OVER_TEXT)
      forgetSignedOutAccount(queryClient)
    } else {
      storeRefusal(queryClient, sender, error)
    }
  }

  const reading = useMutation({
    mutationFn: () => readDeletion(queryClient, accountId, device),
    networkMode: "always",
    onMutate,
    onError,
  })
  const deletion = useMutation({
    mutationKey: DELETION_KEY,
    mutationFn: async (confirmation: Confirmation) => {
      const stay = device.holdNotices(queryClient)
      try {
        await deleteAccount(queryClient, accountId, confirmation, { device, mayBeDeleted })
      } catch (error) {
        stay()
        throw error
      }
    },
    networkMode: "always",
    onMutate,
    onSuccess: (_output, _confirmation, sender) => forgetDeletedAccount(queryClient, device, sender),
    onError,
  })

  return {
    reading,
    deletion,
    /** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
    isDeletingNow: () => queryClient.isMutating({ mutationKey: DELETION_KEY }) > 0,
  }
}

async function readDeletion(client: QueryClient, accountId: string, device: DeviceAccount): Promise<DeletionReading> {
  const account = await rereadAccount(client, accountId)
  const { outcome } = account.deletion
  // There is nothing to delete yet.
  if (outcome === "protected" || outcome === "must_transfer") return { account, unsent: NOTHING_UNSENT }
  return { account, unsent: await device.sendBeforeLeaving(client, accountId) }
}

type DeletionContext = { device: DeviceAccount; mayBeDeleted: RefObject<boolean> }

async function deleteAccount(
  client: QueryClient,
  accountId: string,
  { shown, unsent, isUpToDate }: Confirmation,
  { device, mayBeDeleted }: DeletionContext
): Promise<void> {
  await confirmAccount(client, accountId, null)
  if (!isUpToDate) {
    const latest = await rereadAccount(client, accountId)
    if (!isSameDeletion(shown, latest)) throw new DeletionChangedError(latest)
  }
  const stillUnsent = await device.sendBeforeLeaving(client, accountId)
  if (hasMoreToLose(stillUnsent, unsent)) throw new UnsentGrewError(withSeenRefusals(stillUnsent, unsent))
  try {
    await apiDelete("/me", requestFor(shown))
  } catch (error) {
    if (error instanceof ApiError && error.code === "account_deletion_changed") {
      const latest = await rereadAccount(client, accountId).catch(unlessSessionChanged)
      throw new DeletionChangedError(latest, error.message)
    }
    if (!isOutcomeUnknown(error)) throw error
    mayBeDeleted.current = true
    await confirmAccount(client, accountId, null).catch(unlessSessionChanged)
    throw new DeletionNotConfirmedError(error)
  }
}

function hasMoreToLose(latest: Unsent, agreed: Unsent): boolean {
  return latest.count > agreed.count || (agreed.isKnown && !latest.isKnown) || newRefusals(latest, agreed).length > 0
}

function newRefusals(latest: Unsent, agreed: Unsent): Refusal[] {
  const seen = new Set(agreed.refusals.flatMap(({ ids }) => ids))
  return latest.refusals.filter(({ ids }) => ids.some((id) => !seen.has(id)))
}

/** What was read once counts as seen in the next tries, when it may not be on the device any more. */
function withSeenRefusals(latest: Unsent, agreed: Unsent): Unsent {
  const added = newRefusals(latest, agreed)
  const isRepeated = ({ ids }: Refusal) => added.some((one) => ids.every((id) => one.ids.includes(id)))
  return { ...latest, refusals: [...agreed.refusals.filter((one) => !isRepeated(one)), ...added] }
}

/** A session that is over, or of another account, matters more than what was being done. */
function unlessSessionChanged(error: unknown): null {
  if (isSessionOver(error) || error instanceof AccountChangedError) throw error
  return null
}

function requestFor({ id, deletion }: Account): DeleteAccountRequest {
  return {
    accountId: id,
    closingGroupIds: deletion.outcome === "closes_groups" ? deletion.groups.map((group) => group.id) : [],
  }
}

function isSameDeletion(one: Account, other: Account): boolean {
  return describe(one) === describe(other)
}

function describe({ id, deletion }: Account): string {
  const groupIds = "groups" in deletion ? deletion.groups.map((group) => group.id).toSorted() : []
  return [id, deletion.outcome, ...groupIds].join()
}

/** The API can also fail after the deletion, while it takes the cookie away. */
function isOutcomeUnknown(error: unknown): boolean {
  if (!(error instanceof Error)) return true
  return mayHaveBeenWritten(error) || (error instanceof ApiError && error.status >= 500 && error.code !== "account_busy")
}

/** The account as the refusal tells that it is now, or `null` when it does not tell. */
export function latestAfter(error: unknown, shown: Account): Account | null {
  if (error instanceof DeletionChangedError) return error.latest
  const deletion = deletionRefusedAs(error)
  return deletion && { ...shown, deletion }
}

function deletionRefusedAs(error: unknown): AccountDeletion | null {
  if (!(error instanceof ApiError)) return null
  if (error.code === "superadmin_is_protected") return { outcome: "protected" }
  const refusal = ownerMustTransferGroupErrorSchema.safeParse(error)
  return refusal.success ? { outcome: "must_transfer", groups: refusal.data.details.groups } : null
}

function storeRefusal(client: QueryClient, accountId: string, error: unknown): void {
  const deletion = deletionRefusedAs(error)
  if (deletion) client.setQueryData(accountQuery(accountId).queryKey, (account) => account && { ...account, deletion })
}
