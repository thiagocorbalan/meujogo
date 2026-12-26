"use client"

import { useState } from "react"
import { Button } from "@meujogo/ui/components/ui/button"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { clearPendingCode } from "../sign-in/pending-code"
import { clearLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"

export function SignOutButton() {
  const [isLeaving, setIsLeaving] = useState(false)

  async function signOut() {
    setIsLeaving(true)
    const failure = await endSession()
    if (failure === null) {
      clearPendingCode()
      clearLastGroup()
      return leaveApp()
    }
    if (failure === CONNECTION_ERROR_TEXT) {
      toast.error(failure, { action: { label: "Tentar de novo", onClick: () => void signOut() } })
    } else {
      toast.error(failure)
    }
    setIsLeaving(false)
  }

  return (
    <Button variant="secondary" disabled={isLeaving} onClick={() => void signOut()}>
      Sair
    </Button>
  )
}

async function endSession(): Promise<string | null> {
  try {
    const { error } = await authClient.signOut()
    return error ? error.message || CONNECTION_ERROR_TEXT : null
  } catch {
    return CONNECTION_ERROR_TEXT
  }
}
