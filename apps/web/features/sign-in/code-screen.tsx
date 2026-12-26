"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { iconPath } from "@meujogo/ui/icons"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { LoginBackground, LoginButton, LoginCodeInput, LoginError } from "@meujogo/ui/components/mj/login"
import { Button } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { authClient } from "../../lib/auth-client"
import { accessQuery } from "../access/access-query"
import { LoadingSpinner } from "../access/loading-spinner"
import { withNext } from "../access/safe-next-path"
import { clearPendingCode, readPendingCode, resendWaitSeconds, savePendingCode, type PendingCode } from "./pending-code"
import { NO_CONNECTION, signInFailure, type SignInFailure } from "./sign-in-errors"
import { SignInLoading } from "./sign-in-screen"
import { useHasLeft } from "./use-has-left"

export function CodeScreen({ next }: { next: string | null }) {
  const router = useRouter()
  const [request] = useState(readPendingCode)

  useEffect(() => {
    if (!request) router.replace(withNext("/sign-in", next))
  }, [request, next, router])

  return request ? <CodeForm firstRequest={request} next={next} /> : <SignInLoading />
}

type Step = "check" | "load_access" | "resend"

function CodeForm({ firstRequest, next }: { firstRequest: PendingCode; next: string | null }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const hasLeft = useHasLeft()
  const boxesRef = useRef<HTMLInputElement>(null)
  const [request, setRequest] = useState(firstRequest)
  const [code, setCode] = useState("")
  const [running, setRunning] = useState<Step | null>(null)
  const [failure, setFailure] = useState<(SignInFailure & { step: Step }) | null>(null)
  /** `dead` no longer opens the account; `accepted` was used, and only the access is missing. */
  const [codeStatus, setCodeStatus] = useState<"open" | "dead" | "accepted">("open")
  const [focusRequests, setFocusRequests] = useState(0)
  const wait = useResendWait(request.requestedAt)

  useEffect(() => {
    if (focusRequests > 0) boxesRef.current?.focus()
  }, [focusRequests])

  function start(step: Step) {
    setFailure(null)
    setRunning(step)
  }

  function fail(step: Step, reason: SignInFailure) {
    setFailure({ ...reason, step })
    setRunning(null)
  }

  function restartTyping() {
    setCode("")
    setFocusRequests((count) => count + 1)
  }

  async function check(typed: string) {
    if (running) return
    start("check")
    const reason = await failureOf(() => authClient.signIn.emailOtp({ email: request.email, otp: typed }))
    if (!reason) {
      clearPendingCode()
      setCodeStatus("accepted")
      return loadAccess()
    }
    fail("check", reason)
    if (reason.kind === "dead_code") setCodeStatus("dead")
    if (reason.kind === "wrong_code" || reason.kind === "other") restartTyping()
  }

  async function loadAccess() {
    start("load_access")
    try {
      // A read that started before the sign-in would answer that the person is signed out.
      await queryClient.cancelQueries({ queryKey: accessQuery.queryKey })
      const access = await queryClient.fetchQuery({ ...accessQuery, staleTime: 0 })
      if (access.status === "signed_out") fail("load_access", NO_CONNECTION)
    } catch {
      fail("load_access", NO_CONNECTION)
    }
  }

  async function resend() {
    start("resend")
    const reason = await failureOf(() =>
      authClient.emailOtp.sendVerificationOtp({ email: request.email, type: "sign-in" })
    )
    if (hasLeft.current) return
    if (reason) return fail("resend", reason)

    const renewed = { email: request.email, requestedAt: Date.now() }
    savePendingCode(renewed)
    setRequest(renewed)
    setCodeStatus("open")
    setRunning(null)
    restartTyping()
    toast.success("Código novo enviado.")
  }

  function retry(step: Step) {
    if (step === "check") return void check(code)
    void (step === "resend" ? resend() : loadAccess())
  }

  const isChecking = running === "check" || running === "load_access"
  const isCodeFailure = failure?.kind === "wrong_code" || failure?.kind === "dead_code"
  const isBanned = failure?.kind === "banned"
  const canRetry = failure?.kind === "network" && codeStatus !== "dead"

  function backToSignIn() {
    hasLeft.current = true
    router.push(withNext("/sign-in", next))
  }

  return (
    <LoginBackground>
      <main className="mx-auto flex w-full max-w-[390px] flex-col px-4 pt-3 pb-10">
        <HeaderButton tone="immersive" icon={iconPath("back")} label="Voltar" onClick={backToSignIn} />
        <div className="mt-10 text-center">
          <h1 className="text-[28px] leading-tight font-semibold text-white">Confere seu e-mail</h1>
          <div className="mx-auto mt-2 flex min-h-12 max-w-[300px] items-center justify-center text-[15px] leading-relaxed text-white/70">
            {isChecking ? (
              <LoadingSpinner className="size-6 text-white" />
            ) : (
              <p className="min-w-0 wrap-anywhere">Mandamos um código de 6 dígitos para {request.email}.</p>
            )}
          </div>
        </div>

        <div className="mt-7 flex flex-col items-center gap-3">
          <LoginCodeInput
            ref={boxesRef}
            value={code}
            onChange={(typed) => {
              setCode(typed)
              setFailure(null)
            }}
            onComplete={(typed) => void check(typed)}
            error={isCodeFailure ? failure.text : undefined}
            disabled={running !== null || codeStatus !== "open" || isBanned}
            autoFocus
          />
          {failure && !isCodeFailure ? <LoginError>{failure.text}</LoginError> : null}
          {canRetry ? (
            <Button variant="link" autoFocus onClick={() => retry(failure.step)}>
              Tentar de novo
            </Button>
          ) : null}
        </div>

        <div className="mt-7 flex flex-col items-center gap-2">
          {codeStatus === "dead" ? (
            <LoginButton autoFocus loading={running === "resend"} onClick={() => void resend()}>
              Enviar outro código
            </LoginButton>
          ) : null}
          {codeStatus === "open" ? (
            <Button variant="link" className="gap-1.5" disabled={wait > 0 || running !== null} onClick={() => void resend()}>
              {wait > 0 ? (
                <>
                  Reenviar em <span className="font-num">{formatWait(wait)}</span>
                </>
              ) : (
                "Reenviar código"
              )}
            </Button>
          ) : null}
          <Button variant="link" disabled={isChecking} onClick={backToSignIn}>
            Trocar e-mail
          </Button>
        </div>
      </main>
    </LoginBackground>
  )
}

function useResendWait(requestedAt: number): number {
  const [now, setNow] = useState(Date.now)
  const wait = resendWaitSeconds(requestedAt, Math.max(now, requestedAt))
  const isWaiting = wait > 0

  useEffect(() => {
    if (!isWaiting) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [isWaiting, requestedAt])

  return wait
}

function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

async function failureOf(call: () => Promise<{ error: unknown }>): Promise<SignInFailure | null> {
  try {
    const { error } = await call()
    return error ? signInFailure(error) : null
  } catch (error) {
    return signInFailure(error)
  }
}
