import type { DeviceAccount } from "../../access/device-account"
import { eraseAccount } from "./erased-account"
import { holdNotices, sendBeforeLeaving } from "./kept-commands"
import { forgetDeviceAccount } from "./match-snapshots"

/** All that the device has of an account is of its matches. */
export const matchDevice: DeviceAccount = { holdNotices, sendBeforeLeaving, forget: forgetDeviceAccount, erase: eraseAccount }
