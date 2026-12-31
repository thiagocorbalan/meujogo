"use client"

import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useAccess } from "../../access/access-query"
import { sendLeftCommands } from "./kept-commands"

/** Whatever screen is open, sends what the person marked and did not get there. */
export function PendingSender() {
  const queryClient = useQueryClient()
  const { access } = useAccess()
  const accountId = access.status === "signed_in" ? access.account.id : null

  useEffect(() => {
    if (accountId === null) return
    const send = () => void sendLeftCommands(queryClient, accountId)
    const sendWhenSeen = () => (document.visibilityState === "visible" ? send() : undefined)
    send()
    window.addEventListener("online", send)
    document.addEventListener("visibilitychange", sendWhenSeen)
    return () => {
      window.removeEventListener("online", send)
      document.removeEventListener("visibilitychange", sendWhenSeen)
    }
  }, [queryClient, accountId])

  return null
}
