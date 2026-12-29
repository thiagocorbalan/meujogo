import { useEffect, useId, useRef, useState, type RefObject } from "react"
import type { AssignableRole, GroupRole, GroupSummary, Member } from "@meujogo/shared"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { cn } from "@meujogo/ui/lib/utils"
import { ApiError, errorText } from "../../lib/api-client"
import { SaveButton } from "../forms/save-button"
import { ROLE_LABELS } from "../group-shell/roles"
import { settingsQuery } from "../settings/settings-queries"
import { MemberAvatar } from "./member-avatar"
import { optionsFor, type MemberOptions } from "./member-options"
import { isSavingMembers, MemberGoneError, useIsSavingMembers, useMemberAction, type MemberAction } from "./member-queries"
import {
  goneText,
  memberName,
  playerLine,
  removalQuestion,
  removedText,
  returnText,
  roleChangedText,
  transferQuestion,
  transferredText,
  unlinkedText,
  unlinkQuestion,
} from "./member-texts"

/** The last reading with something to do, which is what stays on the sheet while it closes. */
type Shown = { viewer: GroupRole; member: Member; members: readonly Member[] }

type MemberSheetProps = {
  group: GroupSummary
  members: readonly Member[]
  /** Who the sheet is about; it stays while the sheet closes. */
  memberId: string | null
  isOpen: boolean
  onClose: () => void
  /** Takes the focus when the row that opened the sheet is gone, or has nothing to open any more. */
  listRef: RefObject<HTMLElement | null>
}

/** What can be done with a member. It closes by itself when a new reading of the list leaves nothing to do. */
export function MemberSheet({ group, members, memberId, isOpen, onClose, listRef }: MemberSheetProps) {
  const isSaving = useIsSavingMembers(group.slug)
  const doesRowStay = useRef(false)
  const member = members.find(({ id }) => id === memberId)
  const options = member ? optionsFor(group.role, member, members) : null
  const [shown, setShown] = useState<Shown | null>(null)
  const isShownOld = shown?.member !== member || shown?.members !== members || shown?.viewer !== group.role
  if (member && options && isShownOld) setShown({ viewer: group.role, member, members })
  const shownOptions = shown && optionsFor(shown.viewer, shown.member, shown.members)

  const isOver = isOpen && !isSaving && options === null

  // Otherwise the sheet would open again, without a tap, once there is something to do again.
  useEffect(() => {
    if (isOver) onClose()
  }, [isOver, onClose])

  function close({ rowStays }: { rowStays: boolean }) {
    doesRowStay.current = rowStays
    onClose()
  }

  function returnFocus() {
    const isRowThere = doesRowStay.current
    doesRowStay.current = false
    if (isRowThere) return true
    // Given the list, Base UI would focus its first row, which can be the one about to go away.
    queueMicrotask(() => listRef.current?.focus())
    return false
  }

  return (
    <Sheet
      open={isOpen && !isOver}
      onOpenChange={(open) => (open || isSaving ? undefined : close({ rowStays: true }))}
    >
      <SheetContent
        side="bottom"
        finalFocus={returnFocus}
        className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 overflow-hidden"
      >
        {shown && shownOptions ? (
          <>
            <SheetHeader className="pr-14 wrap-anywhere">
              <SheetTitle className="line-clamp-2">{memberName(shown.member)}</SheetTitle>
              <SheetDescription>{playerLine(shown.member)}</SheetDescription>
            </SheetHeader>
            <MemberActions key={shown.member.id} group={group} member={shown.member} options={shownOptions} onDone={close} />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

type Question = Extract<MemberAction, { type: "unlink" | "remove" | "transfer" }>

/** How the sheet closes once the action is done; `null` keeps it open. */
const AFTERWARDS: Record<MemberAction["type"], { rowStays: boolean } | null> = {
  role: null,
  unlink: { rowStays: true },
  remove: { rowStays: false },
  transfer: { rowStays: false },
}

type MemberActionsProps = {
  group: GroupSummary
  member: Member
  options: MemberOptions
  onDone: (outcome: { rowStays: boolean }) => void
}

function MemberActions({ group, member, options, onDone }: MemberActionsProps) {
  const queryClient = useQueryClient()
  const action = useMemberAction(group.slug)
  const isSaving = useIsSavingMembers(group.slug)
  const isDone = useRef(false)
  const [question, setQuestion] = useState<Question>({ type: "remove", member })
  const [isAsking, setIsAsking] = useState(false)
  const running = action.isPending ? action.variables : null
  const approval = useApproval(group.slug, options.kind !== "transfer")
  const roleError = action.variables?.type === "role" ? action.error : null

  function run(next: MemberAction) {
    if (isSavingMembers(queryClient, group.slug)) return
    action.mutate(next, { onSuccess: () => succeed(next), onError: (error) => fail(next, error) })
  }

  function succeed(done: MemberAction) {
    toast.success(successText(done))
    const outcome = AFTERWARDS[done.type]
    if (outcome) finish(outcome)
  }

  /** What was refused for good leaves nothing to try again here; any other failure is shown next to its button. */
  function fail({ member: target }: MemberAction, error: Error) {
    const isGone = error instanceof MemberGoneError
    if (!isGone && !(error instanceof ApiError && [403, 404, 409].includes(error.status))) return
    toast.error(isGone ? goneText(target) : errorText(error))
    finish({ rowStays: false })
  }

  function finish(outcome: { rowStays: boolean }) {
    isDone.current = true
    setIsAsking(false)
    onDone(outcome)
  }

  function ask(next: Question) {
    if (isSaving) return
    action.reset()
    if (next.type === "remove") approval.readAgain()
    setQuestion(next)
    setIsAsking(true)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {options.kind === "transfer" ? (
        <TransferChoice candidates={options.candidates} onChoose={(chosen) => ask({ type: "transfer", member: chosen })} />
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {/* Not disabled while it saves, or the pill that was tapped would lose the keyboard focus. */}
            <ChoiceField
              label="Papel"
              options={options.roles.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
              value={running?.type === "role" ? running.role : assignableRoleOf(member)}
              onChange={(role) => run({ type: "role", member, role })}
            />
            {roleError ? <ErrorMessage>{errorText(roleError)}</ErrorMessage> : null}
          </div>
          <div className="flex flex-col gap-2">
            {options.canUnlink ? (
              <Button variant="secondary" disabled={isSaving} onClick={() => ask({ type: "unlink", member })}>
                Desfazer vínculo com o jogador
              </Button>
            ) : null}
            <Button variant="destructive" disabled={isSaving} onClick={() => ask({ type: "remove", member })}>
              Remover do grupo
            </Button>
          </div>
        </>
      )}

      <ConfirmDialog
        question={question}
        groupName={group.name}
        notice={approval.isRead ? returnText(approval.isRequired) : null}
        isOpen={isAsking}
        isSaving={isSaving}
        error={roleError ? null : action.error}
        onCancel={() => setIsAsking(false)}
        onConfirm={() => run(question)}
        // Once done, the sheet closes too and decides where the focus goes.
        returnFocus={() => !isDone.current}
      />
    </div>
  )
}

/** Whether who enters waits for an approval. One from before the sheet opened can be old, and does not count. */
function useApproval(slug: string, enabled: boolean) {
  const { data, isError, isFetchedAfterMount, refetch } = useQuery({ ...settingsQuery(slug), staleTime: 0, enabled })
  return {
    isRead: isFetchedAfterMount,
    /** Missing when it could not be read. */
    isRequired: isError ? undefined : data?.requiresApproval,
    readAgain: () => void refetch({ cancelRefetch: false }),
  }
}

function TransferChoice({ candidates, onChoose }: { candidates: readonly Member[]; onChoose: (member: Member) => void }) {
  const [isChoosing, setIsChoosing] = useState(false)
  const choiceId = useId()

  return (
    <>
      <Button
        variant="secondary"
        aria-expanded={isChoosing}
        aria-controls={isChoosing ? choiceId : undefined}
        className="shrink-0"
        onClick={() => setIsChoosing((wasChoosing) => !wasChoosing)}
      >
        Transferir a posse
      </Button>
      {isChoosing ? (
        <div id={choiceId} className="-mx-4 flex flex-col gap-1">
          <p className="px-4 text-sm text-muted-foreground">Escolha quem vai ficar com a posse do grupo.</p>
          <ListGroup className="shrink-0 rounded-none bg-transparent">
            {candidates.map((candidate) => (
              <ListRow
                key={candidate.id}
                height="tall"
                start={<MemberAvatar member={candidate} />}
                title={memberName(candidate)}
                meta={playerLine(candidate)}
                chevron
                onClick={() => onChoose(candidate)}
              />
            ))}
          </ListGroup>
        </div>
      ) : null}
    </>
  )
}

/**
 * Held by the bottom, so that a text that comes late does not push the buttons from under a finger. With the
 * whole notice it is about in the middle of the screen.
 */
const GROWS_UPWARDS =
  "top-auto bottom-(--hold) max-h-[calc(100dvh-var(--hold)-1rem)] translate-y-0 [--hold:max(1rem,calc(50dvh-11rem))] sm:[--hold:max(1rem,calc(50dvh-7.75rem))]"

type ConfirmDialogProps = {
  question: Question
  groupName: string
  /** What else to know before removing somebody. It can come, or change, with the question already open. */
  notice: string | null
  isOpen: boolean
  isSaving: boolean
  error: Error | null
  onCancel: () => void
  onConfirm: () => void
  returnFocus: () => boolean
}

function ConfirmDialog({ question, groupName, notice, isOpen, isSaving, error, onCancel, onConfirm, returnFocus }: ConfirmDialogProps) {
  const isRemoval = question.type === "remove"
  const { title, description } = questionTexts(question, groupName)

  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => (open || isSaving ? undefined : onCancel())}>
      <AlertDialogContent finalFocus={returnFocus} className={cn("wrap-anywhere", isRemoval && GROWS_UPWARDS)}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription render={<div />} className="flex flex-col">
            <p>{description}</p>
            {/* Here before the text, or a screen reader would not read out one that comes late. */}
            {isRemoval ? <p role="status" className="not-empty:mt-1.5">{notice}</p> : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? <ErrorMessage>{errorText(error)}</ErrorMessage> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
          <SaveButton variant={CONFIRM_BUTTONS[question.type].variant} isSaving={isSaving} onClick={onConfirm}>
            {CONFIRM_BUTTONS[question.type].label}
          </SaveButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const CONFIRM_BUTTONS: Record<Question["type"], { label: string; variant: "default" | "destructive" }> = {
  unlink: { label: "Desvincular", variant: "default" },
  remove: { label: "Remover", variant: "destructive" },
  transfer: { label: "Passar o grupo", variant: "default" },
}

function questionTexts({ type, member }: Question, groupName: string): { title: string; description: string } {
  switch (type) {
    case "unlink":
      return unlinkQuestion(member)
    case "remove":
      return removalQuestion(member)
    case "transfer":
      return transferQuestion(member, groupName)
  }
}

function successText(action: MemberAction): string {
  switch (action.type) {
    case "role":
      return roleChangedText(action.member, action.role)
    case "unlink":
      return unlinkedText(action.member)
    case "remove":
      return removedText(action.member)
    case "transfer":
      return transferredText(action.member)
  }
}

function assignableRoleOf({ role }: Member): AssignableRole | undefined {
  return role === "owner" ? undefined : role
}
