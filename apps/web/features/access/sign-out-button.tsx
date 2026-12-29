"use client"

import { useState } from "react"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { Button } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { clearPendingCode } from "../sign-in/pending-code"
import { clearLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"

export function SignOutButton() {
  const { isLeaving, signOut } = useSignOut()

  return (
    <Button variant="secondary" disabled={isLeaving} onClick={signOut}>
      Sair
    </Button>
  )
}

export function SignOutHeaderButton() {
  const { isLeaving, signOut } = useSignOut()

  return <HeaderButton icon={iconPath("sign-out")} label="Sair" disabled={isLeaving} onClick={signOut} />
}

function useSignOut() {
  const [isLeaving, setIsLeaving] = useState(false)

  async function signOut() {
    setIsLeaving(true)
    const failure = await endSession()
    if (failure === null) {
      clearPendingCode()
      clearLastGroup()
      return leaveApp()
    }
    if (failure.kind === "refused") {
      toast.error(failure.text)
    } else {
      toast.error(CONNECTION_ERROR_TEXT, { action: { label: "Tentar de novo", onClick: () => void signOut() } })
    }
    setIsLeaving(false)
  }

  return { isLeaving, signOut: () => void signOut() }
}

type SignOutFailure = { kind: "no_answer" } | { kind: "refused"; text: string }

async function endSession(): Promise<SignOutFailure | null> {
  try {
    const { error } = await authClient.signOut()
    if (!error) return null
    return error.message ? { kind: "refused", text: error.message } : { kind: "no_answer" }
  } catch {
    return { kind: "no_answer" }
  }
}
