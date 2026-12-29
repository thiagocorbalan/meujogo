"use client"

import { useState } from "react"
import { Button } from "@meujogo/ui/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import { ClosedInvite } from "../invite/closed-invite"
import { inviteTokenOf } from "../invite/invite-paths"
import { closedReasonOf, invitedGroupQuery } from "../invite/invite-queries"
import { readPendingCode } from "./pending-code"
import { failureFromUrl } from "./sign-in-errors"
import { SignInLoading, SignInScreen } from "./sign-in-screen"

/** The sign-in, which for who comes from an invite first looks at the invite. */
export function SignInEntry({ next }: { next: string | null }) {
  const token = inviteTokenOf(next)

  return token ? <InvitedSignIn token={token} next={next} /> : <SignInScreen next={next} />
}

function InvitedSignIn({ token, next }: { token: string; next: string | null }) {
  const { data: group, error, isPending } = useQuery(invitedGroupQuery(token))
  const [isEntering, setIsEntering] = useState(hasStartedSigningIn)
  const closed = closedReasonOf(error)

  if (closed && !isEntering) {
    return (
      <ClosedInvite reason={closed}>
        {closed === "invite_expired" ? (
          <Button variant="secondary" onClick={() => setIsEntering(true)}>
            Já pedi para entrar
          </Button>
        ) : null}
      </ClosedInvite>
    )
  }
  if (isPending) return <SignInLoading />
  // Without an answer about the invite, the person can still sign in.
  return <SignInScreen next={next} invitedBy={closed ? undefined : group} />
}

/** Back from Google with a failure, or from the code to change the e-mail. */
function hasStartedSigningIn(): boolean {
  return failureFromUrl(window.location.search) !== null || readPendingCode() !== null
}
