import { useTheme } from "next-themes"
import { Toaster as Sonner, toast, type ExternalToast, type ToasterProps } from "sonner"
import { Icon } from "@meujogo/ui/components/icon"
import { mdiAlert, mdiCheckCircle, mdiCloseOctagon, mdiInformation, mdiLoading } from "@mdi/js"

const FAILURES = "failures"

const Toaster = (props: ToasterProps) => (
  <>
    <ThemedSonner {...props} />
    {/* Apart, because the others pile up with only the last one readable. */}
    <ThemedSonner
      {...props}
      id={FAILURES}
      position="top-center"
      expand
      visibleToasts={5}
      className="toaster-failures"
      containerAriaLabel="Falhas"
    />
  </>
)

const ThemedSonner = (props: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <Icon path={mdiCheckCircle} className="size-5 text-ink" />,
        info: <Icon path={mdiInformation} className="size-5 text-ink" />,
        warning: <Icon path={mdiAlert} className="size-5 text-ink" />,
        error: <Icon path={mdiCloseOctagon} className="size-5 text-ink" />,
        loading: <Icon path={mdiLoading} className="size-5 animate-spin text-ink" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius-xl)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast font-body shadow-none!",
          title: "font-bold text-ink",
          description: "text-fg-2!",
          // The styles of Sonner are more specific than a class.
          actionButton:
            "relative h-9! rounded-full! bg-secondary! px-4! font-body text-[0.8125rem]! font-bold! text-secondary-foreground! after:absolute after:inset-x-0 after:-inset-y-1 focus-visible:shadow-none! focus-visible:ring-3! focus-visible:ring-ring!",
        },
      }}
      {...props}
    />
  )
}

/** Quantos sheets estão na tela: embaixo deles, uma falha espera em vez de passar sem ser vista. */
let covers = 0

/** Deixa os avisos de lance embaixo do que abriu, até chamar o que ela devolve. */
function coverToasts(): () => void {
  covers += 1
  renewFailures()
  return () => {
    covers -= 1
    renewFailures()
  }
}

/** O Sonner só recomeça a contar o tempo de um aviso que muda. */
function renewFailures() {
  for (const shown of toast.getToasts()) {
    if ("title" in shown && shown.toasterId === FAILURES) showFailure(shown.title, shown.id)
  }
}

function showFailure(title: ExternalToast["description"], id?: string | number) {
  return toast.error(title, {
    id,
    duration: covers > 0 ? Infinity : 10_000,
    toasterId: FAILURES,
    className: "pointer-events-none!",
  })
}

type SnackbarOptions = {
  /** Caminho MDI mostrado antes da mensagem. */
  icon?: string
  /** Em milissegundos. */
  duration?: number
}

type NoticeToastOptions = SnackbarOptions & {
  /** De um aviso que já está na tela, para trocar o texto dele. */
  id?: string | number
}

type UndoToastOptions = NoticeToastOptions & {
  label?: string
  /** Por quantos milissegundos a ação ignora o toque, para não ficar com o segundo de um toque duplo. */
  settleMs?: number
}

function Snackbar({ icon, message, children }: { icon?: string; message: string; children?: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex min-h-12 w-(--width) max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg bg-snackbar py-1 pr-2 pl-4 font-body text-white dark:ring-1 dark:ring-white/10"
    >
      {icon ? <Icon path={icon} className="size-5 shrink-0 text-white" /> : null}
      <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight font-semibold wrap-anywhere">{message}</span>
      {children}
    </div>
  )
}

/**
 * Snackbar escuro que só conta o que aconteceu, no pé da tela. O toque passa por
 * ele, para não travar o que está embaixo.
 */
function toastNotice(message: string, { icon, duration = 5000, id }: NoticeToastOptions = {}) {
  // O texto novo de um aviso com ação chega sem ela.
  if (id !== undefined) offers.delete(id)
  return toast.custom(() => <Snackbar icon={icon} message={message} />, {
    id,
    duration,
    position: "bottom-center",
    className: "pointer-events-none!",
  })
}

/**
 * O que não deu certo, um por falha e todos legíveis, no topo da tela. O toque passa por ele, para não
 * travar o que está embaixo.
 */
function toastFailure(message: string, { id }: Pick<NoticeToastOptions, "id"> = {}) {
  return showFailure(<span role="alert">{message}</span>, id)
}

/**
 * Snackbar escuro de desfazer, no pé da tela: superfície `snackbar`, texto branco e a ação em
 * lavender. Fecha sozinho depois de `duration` ou ao tocar na ação; fora dela, o toque passa.
 */
function toastUndo(
  message: string,
  onUndo: () => void,
  { icon, duration = 5000, id: shownId, label = "Desfazer", settleMs = 0 }: UndoToastOptions = {}
) {
  const shownAt = performance.now()
  const undo = whileOffered(onUndo)
  const undoable = toast.custom(
    (id) => (
      <Snackbar icon={icon} message={message}>
        <button
          type="button"
          className="pointer-events-auto relative ml-auto inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-bold text-lavender outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:bg-white/8 focus-visible:ring-3 focus-visible:ring-ring"
          onClick={() => {
            if (performance.now() - shownAt < settleMs) return
            undo()
            toast.dismiss(id)
          }}
        >
          {label}
        </button>
      </Snackbar>
    ),
    { id: shownId, duration, position: "bottom-center", className: "pointer-events-none!" }
  )
  return offered(undoable)
}

/** O que não deu certo e dá para tentar de novo ali mesmo. */
function toastRetry(message: string, onRetry: () => void, { duration }: Pick<SnackbarOptions, "duration"> = {}) {
  return offered(toast.error(message, { duration, action: { label: "Tentar de novo", onClick: whileOffered(onRetry) } }))
}

/** Os avisos em que dá para tocar. */
const offers = new Set<string | number>()
let withdrawals = 0

function offered(id: string | number) {
  offers.add(id)
  return id
}

/** O botão ainda recebe o toque enquanto o aviso sai da tela. */
function whileOffered(onAct: () => void) {
  const before = withdrawals
  return () => {
    if (withdrawals === before) onAct()
  }
}

/** Tira da tela todo aviso com ação, e nenhum deles age mais. Os que só contam algo ficam. */
function withdrawActions() {
  withdrawals += 1
  for (const id of offers) toast.dismiss(id)
  offers.clear()
}

export { coverToasts, Toaster, toast, toastFailure, toastNotice, toastRetry, toastUndo, withdrawActions }
export type { NoticeToastOptions, UndoToastOptions }
