"use client"

import { useState } from "react"
import { HeaderButton } from "@meujogo/ui/components/mj/header"
import { toast, toastRetry } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQueryClient } from "@tanstack/react-query"
import { CONNECTION_ERROR_TEXT } from "../../lib/api-client"
import { useAccountId } from "./access-query"
import { signOut } from "./sign-out"

export function SignOutHeaderButton() {
  const queryClient = useQueryClient()
  const accountId = useAccountId()
  const [isLeaving, setIsLeaving] = useState(false)

  async function leave() {
    setIsLeaving(true)
    const failure = await signOut(queryClient, accountId)
    if (failure === null) return
    if (failure.kind === "refused") {
      toast.error(failure.text)
    } else if (failure.kind === "no_answer") {
      toastRetry(CONNECTION_ERROR_TEXT, () => void leave())
    }
    setIsLeaving(false)
  }

  return <HeaderButton icon={iconPath("sign-out")} label="Sair" disabled={isLeaving} onClick={() => void leave()} />
}
