import { createContext, useContext } from "react"
import type { QueryClient } from "@tanstack/react-query"

/** What the device has of an account besides its session. Whoever keeps it puts it here, for who ends the session. */
export type DeviceAccount = {
  /** Tries to send what the account marked. Tells how many did not go. */
  sendBeforeLeaving: (client: QueryClient, accountId: string) => Promise<number>
  /** Nothing of the account opens on this device any more. What waits to be sent stays. */
  forget: () => Promise<void>
}

export const DeviceAccountContext = createContext<DeviceAccount | null>(null)

export function useDeviceAccount(): DeviceAccount {
  const device = useContext(DeviceAccountContext)
  if (!device) throw new Error("No DeviceAccountContext above")
  return device
}
