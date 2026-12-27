"use client"

import { createContext, use, useMemo, useState, type ReactNode } from "react"
import type { JoinGroupRequest } from "@meujogo/shared"

export type Choice = JoinGroupRequest["choice"]

type InviteFlow = {
  /** Who the person said to be. It goes away with a reload, and then the invite starts over. */
  choice: Choice | null
  setChoice: (choice: Choice | null) => void
}

const InviteFlowContext = createContext<InviteFlow | null>(null)

/** Keeps the choice from one screen of the invite to the other. */
export function InviteFlowProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<Choice | null>(null)
  const flow = useMemo(() => ({ choice, setChoice }), [choice])

  return <InviteFlowContext value={flow}>{children}</InviteFlowContext>
}

export function useInviteFlow(): InviteFlow {
  const flow = use(InviteFlowContext)
  if (!flow) throw new Error("The screens of the invite need an InviteFlowProvider")
  return flow
}
