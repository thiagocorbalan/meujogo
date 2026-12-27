"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import type { InvitedGroup } from "@meujogo/shared"
import { useRouter } from "next/navigation"
import { iconPath } from "@meujogo/ui/icons"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { InviteCard, LoginBackground, LoginButton, LoginError, LoginField } from "@meujogo/ui/components/mj/login"
import { Button } from "@meujogo/ui/components/ui/button"
import { authClient } from "../../lib/auth-client"
import { LoadingSpinner } from "../access/loading-spinner"
import { withNext } from "../access/safe-next-path"
import { crestColors } from "../group-shell/crest-colors"
import { parseEmail } from "./email"
import { readPendingCode, savePendingCode } from "./pending-code"
import { failureFromUrl, googleFailure, INVALID_EMAIL, signInFailure, type SignInFailure } from "./sign-in-errors"
import { useHasLeft } from "./use-has-left"

type Method = "google" | "email"

type SignInScreenProps = {
  next: string | null
  /** The group that invites the person, when an invite brought them here. */
  invitedBy?: InvitedGroup
}

export function SignInScreen({ next, invitedBy }: SignInScreenProps) {
  const router = useRouter()
  const hasLeft = useHasLeft()
  const emailRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState(() => readPendingCode()?.email ?? "")
  const [sending, setSending] = useState<Method | null>(null)
  const [failure, setFailure] = useState(() => failureFromUrl(window.location.search))
  const [lastMethod, setLastMethod] = useState<Method>("email")

  useEffect(() => {
    if (failure?.kind === "invalid_email") emailRef.current?.focus()
  }, [failure])

  useEffect(() => {
    // The browser can restore this page, still locked, when the person comes back from Google.
    const unlock = (event: PageTransitionEvent) => {
      if (event.persisted) setSending(null)
    }
    window.addEventListener("pageshow", unlock)
    return () => window.removeEventListener("pageshow", unlock)
  }, [])

  function start(method: Method) {
    setLastMethod(method)
    setFailure(null)
    setSending(method)
  }

  function fail(reason: SignInFailure) {
    // A new object each time, so repeating the same mistake moves the focus again.
    setFailure({ ...reason })
    setSending(null)
  }

  /** Otherwise a reload would bring back the failure of the previous try. */
  function dropFailureFromUrl() {
    window.history.replaceState(null, "", withNext("/sign-in", next))
  }

  async function enterWithGoogle() {
    dropFailureFromUrl()
    start("google")
    const returnUrl = window.location.origin + withNext("/sign-in", next)
    try {
      const { error } = await authClient.signIn.social({
        provider: "google",
        callbackURL: returnUrl,
        errorCallbackURL: returnUrl,
      })
      if (error) fail(googleFailure(error))
    } catch (error) {
      fail(googleFailure(error))
    }
  }

  async function requestCode() {
    if (sending) return
    dropFailureFromUrl()
    const address = parseEmail(email)
    if (!address) return fail(INVALID_EMAIL)

    start("email")
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" })
      if (hasLeft.current) return
      if (error) return fail(signInFailure(error))
      savePendingCode({ email: address, requestedAt: Date.now() })
      router.push(withNext("/sign-in/code", next))
    } catch (error) {
      fail(signInFailure(error))
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void requestCode()
  }

  const retry = () => void (lastMethod === "google" ? enterWithGoogle() : requestCode())
  const isBelowButtons = failure !== null && failure.kind !== "google" && failure.kind !== "invalid_email"

  return (
    <LoginBackground>
      <main className="mx-auto flex w-full max-w-[390px] flex-col px-4 pt-14 pb-10">
        <BrandMark variant="primary" className="h-12 self-center text-white" />
        <div className="mt-10 text-center">
          <h1 className="text-[28px] leading-tight font-semibold text-white">Entre para jogar</h1>
          <p className="mx-auto mt-2 max-w-[300px] text-[15px] leading-relaxed text-white/70">
            Use sua conta Google ou receba um código no e-mail.
          </p>
        </div>

        {invitedBy ? (
          <InviteCard
            className="mt-7"
            crest={
              <GroupCrest name={invitedBy.name} emblem={invitedBy.emblemUrl} {...crestColors(invitedBy.accentColor)} />
            }
            group={invitedBy.name}
          />
        ) : null}

        <form noValidate onSubmit={submit} className="mt-7 flex flex-col gap-5">
          {failure?.kind === "google" ? <LoginError className="justify-center">{failure.text}</LoginError> : null}
          <LoginButton
            icon={iconPath("google")}
            loading={sending === "google"}
            disabled={sending !== null}
            onClick={() => void enterWithGoogle()}
          >
            Entrar com Google
          </LoginButton>
          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-white/15" />
            <span className="text-sm text-white/55">ou</span>
            <span className="h-px flex-1 bg-white/15" />
          </div>
          <LoginField
            ref={emailRef}
            label="E-mail"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="voce@email.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={sending !== null}
            error={failure?.kind === "invalid_email" ? failure.text : undefined}
          />
          <LoginButton type="submit" variant="outline" loading={sending === "email"} disabled={sending !== null}>
            Receber código
          </LoginButton>
          {isBelowButtons ? (
            <div className="flex flex-col items-center gap-1">
              <LoginError>{failure.text}</LoginError>
              {failure.kind === "network" ? (
                <Button variant="link" onClick={retry}>
                  Tentar de novo
                </Button>
              ) : null}
            </div>
          ) : null}
        </form>

        <p className="mt-8 text-center text-[13px] leading-relaxed text-white/55">
          Ao entrar você aceita os Termos e a Privacidade
        </p>
      </main>
    </LoginBackground>
  )
}

export function SignInLoading() {
  return (
    <LoginBackground>
      <main className="mx-auto flex w-full max-w-[390px] flex-col items-center gap-10 px-4 pt-14 pb-10">
        <BrandMark variant="primary" className="h-12 text-white" />
        <LoadingSpinner className="size-8 text-white" />
      </main>
    </LoginBackground>
  )
}
