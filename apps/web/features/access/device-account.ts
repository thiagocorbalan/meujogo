import { createContext, useContext } from "react"
import type { QueryClient } from "@tanstack/react-query"

/** What an account marked and did not get to the server. */
export type Unsent = {
  count: number
  /** Otherwise there may be more, because the device did not tell all that it has. */
  isKnown: boolean
}

/** What the device has of an account besides its session. Whoever keeps it puts it here, for who ends the session. */
export type DeviceAccount = {
  /** What there is to tell the account waits, until what this gives says that the person stays. */
  holdNotices: (client: QueryClient) => () => void
  /** Tries to send what the account marked. Tells what stayed. */
  sendBeforeLeaving: (client: QueryClient, accountId: string) => Promise<Unsent>
  /** Nothing of the account opens on this device any more. What waits to be sent stays. */
  forget: (accountId: string) => Promise<void>
}

export const DeviceAccountContext = createContext<DeviceAccount | null>(null)

export function useDeviceAccount(): DeviceAccount {
  const device = useContext(DeviceAccountContext)
  if (!device) throw new Error("No DeviceAccountContext above")
  return device
}
